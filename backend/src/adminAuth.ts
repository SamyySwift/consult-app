import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from './db';
import { sendAdminOtpEmail } from './services/email';

/*
 * Dashboard sign-up and sign-in. Both take two steps: the password (or the new
 * account's details) first, then a 6-digit code emailed through Resend. Step
 * one hands back a short-lived "challenge" token naming the account; step two
 * trades the challenge and the code for a dashboard session token.
 *
 * Sign-up is on unless ADMIN_SIGNUP_ENABLED is "false" on Railway. Setting
 * ADMIN_SIGNUP_ALLOWED (comma-separated emails and/or "@domain.com" entries)
 * limits who can sign up while it is on.
 */

const JWT_SECRET = process.env.JWT_SECRET || 'carpital_consult_super_secret_jwt_key_2026';

// Each token type has its own audience so none can stand in for another, and
// a client or driver app token can never open the admin API
const SESSION_AUDIENCE = 'admin-dashboard';
const CHALLENGE_AUDIENCE = 'admin-otp';
const SESSION_LENGTH = '12h';
const CHALLENGE_LENGTH = '30m';

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MIN_PASSWORD_LENGTH = 10;

type Purpose = 'signup' | 'login';

function signupEnabled(): boolean {
  return process.env.ADMIN_SIGNUP_ENABLED?.trim().toLowerCase() !== 'false';
}

function signupAllowedFor(email: string): boolean {
  const entries = (process.env.ADMIN_SIGNUP_ALLOWED || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (entries.length === 0) return true;
  return entries.some((entry) => (entry.startsWith('@') ? email.endsWith(entry) : email === entry));
}

// Compared against when the email is unknown, so a wrong email takes as long
// to refuse as a wrong password and doesn't reveal which emails exist
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// Failed passwords and codes allowed per IP in each window before it is locked out
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; resetAt: number }>();

function lockedOut(ip: string): boolean {
  const entry = failures.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

function recordFailure(ip: string) {
  const entry = failures.get(ip);
  if (!entry || Date.now() > entry.resetAt) {
    failures.set(ip, { count: 1, resetAt: Date.now() + FAILURE_WINDOW_MS });
  } else {
    entry.count++;
  }
}

const hashCode = (code: string) => crypto.createHash('sha256').update(code).digest('hex');

function formatAdmin(row: any) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    fullName: [row.first_name, row.last_name].filter(Boolean).join(' '),
    email: row.email,
  };
}

declare global {
  namespace Express {
    interface Request {
      admin?: ReturnType<typeof formatAdmin>;
    }
  }
}

/** `a***@company.com`, so the dashboard can say where the code went. */
function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

/**
 * Emails a fresh code, replacing any earlier one, and returns the challenge
 * the dashboard sends back with it. Null when the email could not be sent.
 */
async function issueCode(user: { id: string; email: string }, purpose: Purpose): Promise<string | null> {
  const code = crypto.randomInt(100000, 1000000).toString();
  await pool.query(
    `INSERT INTO public.admin_otps (user_id, purpose, code_hash, attempts, expires_at, created_at)
     VALUES ($1, $2, $3, 0, $4, NOW())
     ON CONFLICT (user_id) DO UPDATE
       SET purpose = EXCLUDED.purpose, code_hash = EXCLUDED.code_hash, attempts = 0,
           expires_at = EXCLUDED.expires_at, created_at = NOW()`,
    [user.id, purpose, hashCode(code), new Date(Date.now() + CODE_LIFETIME_MS)]
  );

  if (!(await sendAdminOtpEmail(user.email, code, purpose))) {
    await pool.query('DELETE FROM public.admin_otps WHERE user_id = $1', [user.id]);
    return null;
  }

  return jwt.sign({ id: user.id, purpose }, JWT_SECRET, {
    audience: CHALLENGE_AUDIENCE,
    expiresIn: CHALLENGE_LENGTH,
  });
}

function readChallenge(challenge: unknown): { id: string; purpose: Purpose } | null {
  if (typeof challenge !== 'string') return null;
  try {
    return jwt.verify(challenge, JWT_SECRET, { audience: CHALLENGE_AUDIENCE }) as { id: string; purpose: Purpose };
  } catch {
    return null;
  }
}

/**
 * Lets a request through only with a dashboard token for a verified user who
 * is still an admin, so removing someone's role or account signs them out at once.
 */
export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in to continue' });
    return;
  }

  let adminId: string;
  try {
    const decoded = jwt.verify(header.slice(7), JWT_SECRET, { audience: SESSION_AUDIENCE }) as { id: string };
    adminId = decoded.id;
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT id, first_name, last_name, email FROM public.users
       WHERE id = $1 AND role = 'admin' AND is_verified = TRUE AND deleted_at IS NULL`,
      [adminId]
    );
    if (result.rows.length === 0) {
      res.status(401).json({ error: 'This account no longer has admin access' });
      return;
    }
    req.admin = formatAdmin(result.rows[0]);
    next();
  } catch (err) {
    console.error('Admin auth check failed:', err);
    res.status(500).json({ error: 'Could not check your session' });
  }
}

export const adminAuthRouter = Router();

// -------------------------------------------------------------
// GET /api/admin/auth/config - whether the dashboard offers sign-up
// -------------------------------------------------------------
adminAuthRouter.get('/config', (_req: Request, res: Response) => {
  res.json({ signupEnabled: signupEnabled() });
});

// -------------------------------------------------------------
// POST /api/admin/auth/signup - step one of creating an admin
// -------------------------------------------------------------
adminAuthRouter.post('/signup', async (req: Request, res: Response): Promise<void> => {
  if (!signupEnabled()) {
    res.status(403).json({ error: 'Admin sign-up is turned off' });
    return;
  }

  const { firstName, lastName, email, password } = req.body || {};
  if (typeof firstName !== 'string' || !firstName.trim() || typeof email !== 'string' || !email.trim()) {
    res.status(400).json({ error: 'First name and email are required' });
    return;
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    res.status(400).json({ error: `The password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Enter a valid email address' });
    return;
  }
  if (!signupAllowedFor(cleanEmail)) {
    res.status(403).json({ error: 'This email is not allowed to create an admin account' });
    return;
  }

  try {
    const existing = await pool.query(
      `SELECT id, role, is_verified FROM public.users WHERE email = $1 AND deleted_at IS NULL`,
      [cleanEmail]
    );
    const found = existing.rows[0];

    if (found && found.role !== 'admin') {
      // Taking it over would overwrite a client's or driver's password
      res.status(409).json({ error: 'This email already belongs to an app account. Use a different email.' });
      return;
    }
    if (found?.is_verified) {
      res.status(409).json({ error: 'An admin account with this email already exists. Sign in instead.' });
      return;
    }

    const hash = await bcrypt.hash(password, 12);
    const first = firstName.trim();
    const last = typeof lastName === 'string' ? lastName.trim() : '';

    // An unfinished sign-up for the same email is simply started over
    const saved = found
      ? await pool.query(
          `UPDATE public.users SET first_name = $1, last_name = $2, password_hash = $3, updated_at = NOW()
           WHERE id = $4 RETURNING id, email`,
          [first, last, hash, found.id]
        )
      : await pool.query(
          `INSERT INTO public.users (first_name, last_name, email, password_hash, role, is_verified)
           VALUES ($1, $2, $3, $4, 'admin', FALSE) RETURNING id, email`,
          [first, last, cleanEmail, hash]
        );

    const challenge = await issueCode(saved.rows[0], 'signup');
    if (!challenge) {
      res.status(502).json({ error: 'We could not send the confirmation email. Please try again.' });
      return;
    }
    res.status(201).json({ challenge, purpose: 'signup', sentTo: maskEmail(cleanEmail) });
  } catch (err) {
    console.error('Admin sign-up error:', err);
    res.status(500).json({ error: 'Server error during sign-up' });
  }
});

// -------------------------------------------------------------
// POST /api/admin/auth/login - step one of signing in
// -------------------------------------------------------------
adminAuthRouter.post('/login', async (req: Request, res: Response): Promise<void> => {
  const ip = req.ip || 'unknown';
  if (lockedOut(ip)) {
    res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
    return;
  }

  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT id, email, password_hash, is_verified FROM public.users
       WHERE email = $1 AND role = 'admin' AND deleted_at IS NULL`,
      [email.trim().toLowerCase()]
    );
    const row = result.rows[0];
    const matches = await bcrypt.compare(password, row?.password_hash || DUMMY_HASH);

    if (!row || !matches) {
      recordFailure(ip);
      res.status(401).json({ error: 'Incorrect email or password' });
      return;
    }

    failures.delete(ip);
    // Someone who never confirmed their sign-up finishes that instead
    const purpose: Purpose = row.is_verified ? 'login' : 'signup';
    const challenge = await issueCode(row, purpose);
    if (!challenge) {
      res.status(502).json({ error: 'We could not send your sign-in code. Please try again.' });
      return;
    }
    res.json({ challenge, purpose, sentTo: maskEmail(row.email) });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Server error during sign-in' });
  }
});

// -------------------------------------------------------------
// POST /api/admin/auth/verify - step two: the emailed code
// -------------------------------------------------------------
adminAuthRouter.post('/verify', async (req: Request, res: Response): Promise<void> => {
  const ip = req.ip || 'unknown';
  if (lockedOut(ip)) {
    res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
    return;
  }

  const challenge = readChallenge(req.body?.challenge);
  if (!challenge) {
    res.status(401).json({ error: 'This sign-in has timed out. Please start again.', code: 'CHALLENGE_EXPIRED' });
    return;
  }
  const code = String(req.body?.code ?? '').replace(/\s/g, '');

  try {
    const result = await pool.query(
      `SELECT code_hash, attempts, expires_at FROM public.admin_otps WHERE user_id = $1 AND purpose = $2`,
      [challenge.id, challenge.purpose]
    );
    const otp = result.rows[0];

    if (!otp || new Date(otp.expires_at) < new Date() || otp.attempts >= MAX_CODE_ATTEMPTS) {
      res.status(400).json({ error: 'This code has expired. Send a new one.', code: 'CODE_EXPIRED' });
      return;
    }

    const matches =
      /^\d{6}$/.test(code) &&
      crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(otp.code_hash));

    if (!matches) {
      recordFailure(ip);
      await pool.query('UPDATE public.admin_otps SET attempts = attempts + 1 WHERE user_id = $1', [challenge.id]);
      const left = MAX_CODE_ATTEMPTS - otp.attempts - 1;
      res.status(400).json({
        error: left > 0 ? `Incorrect code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Send a new one.',
        code: left > 0 ? 'CODE_WRONG' : 'CODE_EXPIRED',
      });
      return;
    }

    await pool.query('DELETE FROM public.admin_otps WHERE user_id = $1', [challenge.id]);
    const user = await pool.query(
      `UPDATE public.users SET is_verified = TRUE, updated_at = NOW()
       WHERE id = $1 AND role = 'admin' AND deleted_at IS NULL
       RETURNING id, first_name, last_name, email`,
      [challenge.id]
    );
    if (user.rows.length === 0) {
      res.status(401).json({ error: 'This account no longer has admin access' });
      return;
    }

    failures.delete(ip);
    const token = jwt.sign({ id: challenge.id, role: 'admin' }, JWT_SECRET, {
      audience: SESSION_AUDIENCE,
      expiresIn: SESSION_LENGTH,
    });
    res.json({ token, admin: formatAdmin(user.rows[0]) });
  } catch (err) {
    console.error('Admin code check error:', err);
    res.status(500).json({ error: 'Server error checking the code' });
  }
});

// -------------------------------------------------------------
// POST /api/admin/auth/resend - a new code for the same challenge
// -------------------------------------------------------------
adminAuthRouter.post('/resend', async (req: Request, res: Response): Promise<void> => {
  const challenge = readChallenge(req.body?.challenge);
  if (!challenge) {
    res.status(401).json({ error: 'This sign-in has timed out. Please start again.', code: 'CHALLENGE_EXPIRED' });
    return;
  }

  try {
    const last = await pool.query('SELECT created_at FROM public.admin_otps WHERE user_id = $1', [challenge.id]);
    const sentAt = last.rows[0] ? new Date(last.rows[0].created_at).getTime() : 0;
    if (Date.now() - sentAt < RESEND_COOLDOWN_MS) {
      res.status(429).json({ error: 'Please wait a few seconds before asking for another code.' });
      return;
    }

    const user = await pool.query(
      `SELECT id, email FROM public.users WHERE id = $1 AND role = 'admin' AND deleted_at IS NULL`,
      [challenge.id]
    );
    if (user.rows.length === 0) {
      res.status(401).json({ error: 'This account no longer has admin access' });
      return;
    }

    const fresh = await issueCode(user.rows[0], challenge.purpose);
    if (!fresh) {
      res.status(502).json({ error: 'We could not send the email. Please try again.' });
      return;
    }
    res.json({ challenge: fresh, purpose: challenge.purpose, sentTo: maskEmail(user.rows[0].email) });
  } catch (err) {
    console.error('Admin code resend error:', err);
    res.status(500).json({ error: 'Server error sending a new code' });
  }
});

// -------------------------------------------------------------
// GET /api/admin/auth/me - who the stored token belongs to
// -------------------------------------------------------------
adminAuthRouter.get('/me', requireAdmin, (req: Request, res: Response) => {
  res.json({ admin: req.admin });
});
