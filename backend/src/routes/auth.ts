import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db';
import { sendOtpEmail, sendWelcomeEmail } from '../services/email';

export const authRouter = Router();

const JWT_SECRET = process.env.JWT_SECRET || 'carpital_consult_super_secret_jwt_key_2026';

function generate6DigitOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// -------------------------------------------------------------
// POST /register
// -------------------------------------------------------------
authRouter.post('/register', async (req: Request, res: Response): Promise<void> => {
  const { firstName, lastName, email, phone, password } = req.body;

  if (!email || !password || !firstName || !phone || !phone.toString().trim()) {
    res.status(400).json({ error: 'First name, email, phone number, and password are required' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanFirst = firstName.trim();
  const cleanLast = (lastName || '').trim();
  const cleanPhone = (phone || '').trim();

  try {
    // Check if verified user exists
    const existing = await pool.query('SELECT id, is_verified FROM public.users WHERE email = $1 AND deleted_at IS NULL', [cleanEmail]);
    if (existing.rows.length > 0 && existing.rows[0].is_verified) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    let userId: string;

    if (existing.rows.length > 0) {
      // User exists but unverified: update password and names
      const updated = await pool.query(
        `UPDATE public.users 
         SET first_name = $1, last_name = $2, phone = $3, password_hash = $4, updated_at = NOW() 
         WHERE email = $5 RETURNING id`,
        [cleanFirst, cleanLast, cleanPhone, passwordHash, cleanEmail]
      );
      userId = updated.rows[0].id;
    } else {
      // Create new user
      const inserted = await pool.query(
        `INSERT INTO public.users (first_name, last_name, email, phone, password_hash)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [cleanFirst, cleanLast, cleanEmail, cleanPhone, passwordHash]
      );
      userId = inserted.rows[0].id;
    }

    // Generate 6-digit OTP
    const otp = generate6DigitOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Invalidate old unverified OTPs for this email
    await pool.query(
      `DELETE FROM public.email_verifications WHERE email = $1`,
      [cleanEmail]
    );

    // Save new OTP
    await pool.query(
      `INSERT INTO public.email_verifications (email, otp_code, expires_at)
       VALUES ($1, $2, $3)`,
      [cleanEmail, otp, expiresAt]
    );

    // Dispatch OTP via Resend
    await sendOtpEmail(cleanEmail, otp);

    res.status(201).json({
      success: true,
      message: 'Verification code sent to your email',
      email: cleanEmail,
      userId,
    });
  } catch (err: any) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Server error during registration. Please try again.' });
  }
});

// -------------------------------------------------------------
// POST /verify-otp
// -------------------------------------------------------------
authRouter.post('/verify-otp', async (req: Request, res: Response): Promise<void> => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    res.status(400).json({ error: 'Email and OTP code are required' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanOtp = otp.toString().trim();

  try {
    const result = await pool.query(
      `SELECT id, expires_at, verified 
       FROM public.email_verifications 
       WHERE email = $1 AND otp_code = $2 
       ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail, cleanOtp]
    );

    if (result.rows.length === 0) {
      res.status(400).json({ error: 'Invalid verification code' });
      return;
    }

    const verification = result.rows[0];

    if (new Date(verification.expires_at) < new Date()) {
      res.status(400).json({ error: 'Verification code has expired. Please request a new one.' });
      return;
    }

    // Mark verification as used
    await pool.query(
      `UPDATE public.email_verifications SET verified = TRUE WHERE id = $1`,
      [verification.id]
    );

    // Mark user as verified
    const userUpdate = await pool.query(
      `UPDATE public.users 
       SET is_verified = TRUE, updated_at = NOW() 
       WHERE email = $1 
       RETURNING id, first_name, last_name, email, phone, avatar_url, role, created_at`,
      [cleanEmail]
    );

    if (userUpdate.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = userUpdate.rows[0];

    // Fire and forget: a welcome email must never hold up or fail the sign-up
    void sendWelcomeEmail(user.email, user.first_name);

    // Issue JWT Token
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      message: 'Email verified successfully',
      token,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatar_url,
        createdAt: user.created_at,
      },
    });
  } catch (err: any) {
    console.error('OTP verification error:', err);
    res.status(500).json({ error: 'Server error verifying OTP' });
  }
});

// -------------------------------------------------------------
// POST /resend-otp
// -------------------------------------------------------------
authRouter.post('/resend-otp', async (req: Request, res: Response): Promise<void> => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: 'Email is required' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();

  try {
    const user = await pool.query('SELECT id, is_verified FROM public.users WHERE email = $1 AND deleted_at IS NULL', [cleanEmail]);
    if (user.rows.length === 0) {
      res.status(404).json({ error: 'No account found with this email' });
      return;
    }

    if (user.rows[0].is_verified) {
      res.status(400).json({ error: 'This account is already verified. Please sign in.' });
      return;
    }

    const otp = generate6DigitOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await pool.query(
      `DELETE FROM public.email_verifications WHERE email = $1`,
      [cleanEmail]
    );

    await pool.query(
      `INSERT INTO public.email_verifications (email, otp_code, expires_at)
       VALUES ($1, $2, $3)`,
      [cleanEmail, otp, expiresAt]
    );

    await sendOtpEmail(cleanEmail, otp);

    res.json({
      success: true,
      message: 'New verification code sent to your email',
    });
  } catch (err: any) {
    console.error('Resend OTP error:', err);
    res.status(500).json({ error: 'Failed to resend code' });
  }
});

// -------------------------------------------------------------
// POST /login
// -------------------------------------------------------------
authRouter.post('/login', async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();

  try {
    const result = await pool.query(
      `SELECT id, first_name, last_name, email, phone, password_hash, avatar_url, role, is_verified, created_at 
       FROM public.users WHERE email = $1 AND deleted_at IS NULL`,
      [cleanEmail]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const user = result.rows[0];

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.is_verified) {
      // Re-send OTP if unverified
      const otp = generate6DigitOtp();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await pool.query(`DELETE FROM public.email_verifications WHERE email = $1`, [cleanEmail]);
      await pool.query(
        `INSERT INTO public.email_verifications (email, otp_code, expires_at) VALUES ($1, $2, $3)`,
        [cleanEmail, otp, expiresAt]
      );
      await sendOtpEmail(cleanEmail, otp);

      res.status(403).json({
        error: 'Email not verified. A new verification code has been sent.',
        code: 'EMAIL_NOT_VERIFIED',
        email: cleanEmail,
      });
      return;
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatar_url,
        createdAt: user.created_at,
      },
    });
  } catch (err: any) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error during login' });
  }
});

// -------------------------------------------------------------
// POST /apple - Sign in or Register with Apple ID
// -------------------------------------------------------------
authRouter.post('/apple', async (req: Request, res: Response): Promise<void> => {
  const { appleId, identityToken, email, firstName, lastName } = req.body;

  if (!appleId) {
    res.status(400).json({ error: 'appleId is required' });
    return;
  }

  try {
    let tokenEmail: string | undefined;
    if (identityToken) {
      try {
        const decoded = jwt.decode(identityToken) as { email?: string; sub?: string } | null;
        if (decoded?.email) tokenEmail = decoded.email;
      } catch (_) {}
    }

    const cleanEmail = (email || tokenEmail || `${appleId}@privaterelay.appleid.com`).toLowerCase().trim();

    // Check if user exists by appleId or email
    let userQuery = await pool.query(
      `SELECT id, first_name, last_name, email, phone, avatar_url, role, is_verified, created_at, apple_id
       FROM public.users
       WHERE (apple_id = $1 OR email = $2) AND deleted_at IS NULL
       LIMIT 1`,
      [appleId, cleanEmail]
    );

    let user: any;

    if (userQuery.rows.length > 0) {
      user = userQuery.rows[0];
      if (!user.apple_id || !user.is_verified) {
        const updateRes = await pool.query(
          `UPDATE public.users
           SET apple_id = $1, is_verified = TRUE, updated_at = NOW()
           WHERE id = $2
           RETURNING id, first_name, last_name, email, phone, avatar_url, role, created_at`,
          [appleId, user.id]
        );
        user = updateRes.rows[0];
      }
    } else {
      const cleanFirst = (firstName || '').trim() || 'Apple';
      const cleanLast = (lastName || '').trim() || 'User';

      const insertRes = await pool.query(
        `INSERT INTO public.users (first_name, last_name, email, apple_id, password_hash, is_verified, role)
         VALUES ($1, $2, $3, $4, '', TRUE, 'client')
         RETURNING id, first_name, last_name, email, phone, avatar_url, role, created_at`,
        [cleanFirst, cleanLast, cleanEmail, appleId]
      );
      user = insertRes.rows[0];
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role || 'client' },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone || '',
        avatarUrl: user.avatar_url,
        createdAt: user.created_at,
      },
    });
  } catch (err: any) {
    console.error('Apple auth error:', err);
    res.status(500).json({ error: 'Server error during Apple Sign-In: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /google - Sign in or Register with Google OAuth
// -------------------------------------------------------------
authRouter.post('/google', async (req: Request, res: Response): Promise<void> => {
  const { googleId, idToken, email, firstName, lastName, avatarUrl } = req.body;

  if (!email && !googleId && !idToken) {
    res.status(400).json({ error: 'email, googleId, or idToken is required' });
    return;
  }

  try {
    let tokenEmail: string | undefined;
    let tokenSub: string | undefined;
    let tokenName: string | undefined;
    let tokenPicture: string | undefined;

    if (idToken) {
      try {
        const decoded = jwt.decode(idToken) as any;
        if (decoded?.email) tokenEmail = decoded.email;
        if (decoded?.sub) tokenSub = decoded.sub;
        if (decoded?.name) tokenName = decoded.name;
        if (decoded?.picture) tokenPicture = decoded.picture;
      } catch (_) {}
    }

    const cleanEmail = (email || tokenEmail || '').toLowerCase().trim();
    const effectiveGoogleId = googleId || tokenSub || '';

    if (!cleanEmail && !effectiveGoogleId) {
      res.status(400).json({ error: 'Valid Google account credentials required' });
      return;
    }

    // Check if user exists by google_id or email
    let userQuery = await pool.query(
      `SELECT id, first_name, last_name, email, phone, avatar_url, role, is_verified, created_at, google_id
       FROM public.users
       WHERE ((google_id IS NOT NULL AND google_id = $1) OR email = $2) AND deleted_at IS NULL
       LIMIT 1`,
      [effectiveGoogleId, cleanEmail]
    );

    let user: any;

    if (userQuery.rows.length > 0) {
      user = userQuery.rows[0];
      const updates: string[] = ['is_verified = TRUE', 'updated_at = NOW()'];
      const params: any[] = [];
      let paramIdx = 1;

      if (!user.google_id && effectiveGoogleId) {
        updates.push(`google_id = $${paramIdx++}`);
        params.push(effectiveGoogleId);
      }
      if (!user.avatar_url && (avatarUrl || tokenPicture)) {
        updates.push(`avatar_url = $${paramIdx++}`);
        params.push(avatarUrl || tokenPicture);
      }

      params.push(user.id);
      const updateRes = await pool.query(
        `UPDATE public.users SET ${updates.join(', ')} WHERE id = $${paramIdx}
         RETURNING id, first_name, last_name, email, phone, avatar_url, role, created_at`,
        params
      );
      user = updateRes.rows[0];
    } else {
      let cleanFirst = (firstName || '').trim();
      let cleanLast = (lastName || '').trim();

      if (!cleanFirst && tokenName) {
        const parts = tokenName.trim().split(' ');
        cleanFirst = parts[0] || 'Google';
        cleanLast = parts.slice(1).join(' ') || 'User';
      }

      if (!cleanFirst) cleanFirst = 'Google';
      if (!cleanLast) cleanLast = 'User';

      const insertRes = await pool.query(
        `INSERT INTO public.users (first_name, last_name, email, google_id, password_hash, avatar_url, is_verified, role)
         VALUES ($1, $2, $3, $4, '', $5, TRUE, 'client')
         RETURNING id, first_name, last_name, email, phone, avatar_url, role, created_at`,
        [cleanFirst, cleanLast, cleanEmail, effectiveGoogleId, avatarUrl || tokenPicture || null]
      );
      user = insertRes.rows[0];
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role || 'client' },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone || '',
        avatarUrl: user.avatar_url,
        createdAt: user.created_at,
      },
    });
  } catch (err: any) {
    console.error('Google auth error:', err);
    res.status(500).json({ error: 'Server error during Google Sign-In: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /guest - A browsing-only token
//
// App Store guideline 5.1.1(v) requires the parts of the app that are not
// account based to work without registering, and pricing a move needs address
// search and routing. Those endpoints cost money per call, so rather than
// opening them to the world they accept this token: separate secret, short
// lived, carries no user id, and is rejected everywhere else because every
// other route verifies against JWT_SECRET.
// -------------------------------------------------------------
export const GUEST_JWT_SECRET = `${JWT_SECRET}:guest-browse`;

authRouter.post('/guest', async (_req: Request, res: Response): Promise<void> => {
  try {
    const token = jwt.sign({ scope: 'browse' }, GUEST_JWT_SECRET, {
      expiresIn: '12h',
    });
    res.json({ success: true, token });
  } catch (err: any) {
    console.error('Guest token error:', err);
    res.status(500).json({ error: 'Could not start a browsing session' });
  }
});

// -------------------------------------------------------------
// GET /me (Current User Profile)
// -------------------------------------------------------------
authRouter.get('/me', async (req: Request, res: Response): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized. Token required.' });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string };
    const result = await pool.query(
      `SELECT id, first_name, last_name, email, phone, avatar_url, role, created_at 
       FROM public.users WHERE id = $1 AND deleted_at IS NULL`,
      [decoded.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = result.rows[0];
    res.json({
      id: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatar_url,
      createdAt: user.created_at,
    });
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

// -------------------------------------------------------------
// PUT /api/auth/profile (Update Profile & Avatar)
// -------------------------------------------------------------
authRouter.put('/profile', async (req: Request, res: Response): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized. Token required.' });
    return;
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string };
    const { firstName, lastName, phone, avatarUrl } = req.body;

    const result = await pool.query(
      `UPDATE public.users 
       SET first_name = COALESCE($1, first_name),
           last_name = COALESCE($2, last_name),
           phone = COALESCE($3, phone),
           avatar_url = COALESCE($4, avatar_url),
           updated_at = NOW()
       WHERE id = $5 AND deleted_at IS NULL
       RETURNING id, first_name, last_name, email, phone, avatar_url, role, created_at`,
      [firstName || null, lastName || null, phone || null, avatarUrl || null, decoded.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = result.rows[0];
    res.json({
      success: true,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatar_url,
        createdAt: user.created_at,
      },
    });
  } catch (err: any) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Server error updating profile' });
  }
});


// -------------------------------------------------------------
// DELETE /account (Permanently delete the signed-in user's account)
//
// App Store Guideline 5.1.1(v) requires an in-app way to initiate and
// complete account deletion. Personal data is erased immediately; the
// booking rows themselves are retained in anonymised form because they
// are financial/transport records we are required to keep, and after
// this runs they can no longer be linked back to a person.
// -------------------------------------------------------------
authRouter.delete('/account', async (req: Request, res: Response): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized. Token required.' });
    return;
  }

  const token = authHeader.split(' ')[1];

  let userId: string;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string };
    userId = decoded.id;
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(
      `SELECT id, email FROM public.users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [userId]
    );

    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Account not found or already deleted' });
      return;
    }

    const originalEmail: string = existing.rows[0].email;

    // Cancel anything still in flight so no driver is left heading to a
    // pickup for an account that no longer exists.
    await client.query(
      `UPDATE public.bookings
       SET status = 'cancelled', updated_at = NOW()
       WHERE user_id = $1
         AND status NOT IN ('completed', 'cancelled')`,
      [userId]
    );

    // Strip personal data from the booking records we keep.
    await client.query(
      `UPDATE public.bookings
       SET pickup_address = 'Deleted account',
           dropoff_address = 'Deleted account',
           pickup_lat = NULL,
           pickup_lng = NULL,
           dropoff_lat = NULL,
           dropoff_lng = NULL,
           driver_lat = NULL,
           driver_lng = NULL,
           document_paths = '[]'::jsonb,
           updated_at = NOW()
       WHERE user_id = $1`,
      [userId]
    );

    // Remove everything that exists only to reach or identify this person.
    await client.query(`DELETE FROM public.device_tokens WHERE user_id = $1`, [userId]);
    await client.query(`DELETE FROM public.notifications WHERE user_id = $1`, [userId]);
    await client.query(`DELETE FROM public.email_verifications WHERE email = $1`, [originalEmail]);

    // Scrub the user row itself. The email is rewritten to a non-routable
    // placeholder so the UNIQUE index is freed and the address can be used
    // to sign up again, and every credential is cleared so the account can
    // never be signed into with a password, Apple ID or Google account.
    await client.query(
      `UPDATE public.users
       SET first_name = 'Deleted',
           last_name = 'Account',
           email = CONCAT('deleted-', id::text, '@deleted.invalid'),
           password_hash = NULL,
           phone = '',
           avatar_url = NULL,
           apple_id = NULL,
           google_id = NULL,
           date_of_birth = NULL,
           residential_address = NULL,
           state_lga = NULL,
           emergency_contact_name = NULL,
           emergency_contact_phone = NULL,
           emergency_contact_relationship = NULL,
           nin_number = NULL,
           license_number = NULL,
           driver_license_image = NULL,
           vehicle_type = NULL,
           vehicle_plate = NULL,
           current_lat = NULL,
           current_lng = NULL,
           is_online = FALSE,
           is_verified = FALSE,
           deleted_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [userId]
    );

    await client.query('COMMIT');

    res.json({
      success: true,
      message: 'Your account and personal data have been permanently deleted.',
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Server error deleting account' });
  } finally {
    client.release();
  }
});
