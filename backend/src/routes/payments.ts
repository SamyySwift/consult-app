import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../db';
import { notifyPaymentFailed, notifyPaymentReceived } from '../services/bookingNotifications';

export const paymentsRouter = Router();

const JWT_SECRET = process.env.JWT_SECRET || 'carpital_consult_super_secret_jwt_key_2026';
const PAYSTACK_API = 'https://api.paystack.co';

// What the client's payment-method picker may ask Paystack to show
const CHANNELS: Record<string, string[]> = {
  card: ['card'],
  bank_transfer: ['bank_transfer', 'bank'],
  ussd: ['ussd'],
};

function paystackSecret(): string | null {
  return process.env.PAYSTACK_SECRET_KEY || null;
}

function authUserId(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  try {
    return (jwt.verify(header.split(' ')[1], JWT_SECRET) as { id: string }).id;
  } catch (_) {
    return null;
  }
}

function callbackUrl(req: Request): string {
  if (process.env.PAYSTACK_CALLBACK_URL) return process.env.PAYSTACK_CALLBACK_URL;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol;
  return `${proto}://${req.get('host')}/api/payments/callback`;
}

async function paystack(path: string, init?: { method?: string; body?: unknown }) {
  const res = await fetch(`${PAYSTACK_API}${path}`, {
    method: init?.method || 'GET',
    headers: {
      Authorization: `Bearer ${paystackSecret()}`,
      'Content-Type': 'application/json',
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json.status === false) {
    throw new Error(json.message || `Paystack request failed (${res.status})`);
  }
  return json.data;
}

/**
 * Marks the booking paid once Paystack confirms a successful charge for the
 * exact amount. Shared by verify (client-triggered) and the webhook.
 * Idempotent: a booking that is already paid is left untouched.
 */
async function applySuccessfulCharge(tx: any): Promise<{ ok: boolean; reason?: string; bookingId?: string }> {
  if (!tx || tx.status !== 'success') return { ok: false, reason: 'Payment not successful' };

  const bookingId: string | undefined = tx.metadata?.booking_id;
  const found = await pool.query(
    `SELECT id, total_amount, payment_status
       FROM public.bookings
      WHERE payment_reference = $1 OR ($2::text IS NOT NULL AND id::text = $2)
      LIMIT 1`,
    [tx.reference, bookingId || null]
  );
  if (found.rows.length === 0) return { ok: false, reason: 'Booking not found for payment' };

  const booking = found.rows[0];
  if (booking.payment_status === 'paid') return { ok: true, bookingId: booking.id };

  const expectedKobo = Math.round(Number(booking.total_amount) * 100);
  if (tx.currency !== 'NGN' || Number(tx.amount) !== expectedKobo) {
    console.error(`Paystack amount mismatch for booking ${booking.id}: got ${tx.amount} ${tx.currency}, expected ${expectedKobo} NGN`);
    return { ok: false, reason: 'Paid amount does not match booking total' };
  }

  const paid = await pool.query(
    `UPDATE public.bookings
        SET payment_status = 'paid',
            payment_reference = $2,
            payment_channel = $3,
            paid_at = NOW(),
            updated_at = NOW()
      WHERE id = $1 AND payment_status <> 'paid'`,
    [booking.id, tx.reference, tx.channel || null]
  );

  // Only on the transition, so the verify call and the webhook racing over the
  // same charge still confirm the booking to the client exactly once
  if (paid.rowCount) void notifyPaymentReceived(booking.id);

  return { ok: true, bookingId: booking.id };
}

/**
 * A charge that did not go through. The booking stays as it is — nothing was
 * taken — but the client is told, so an unpaid booking doesn't sit in silence
 * until it is cancelled from under them.
 */
async function handleFailedCharge(tx: any): Promise<void> {
  if (!tx) return;

  const bookingId: string | undefined = tx.metadata?.booking_id;
  const found = await pool.query(
    `SELECT id, payment_status
       FROM public.bookings
      WHERE payment_reference = $1 OR ($2::text IS NOT NULL AND id::text = $2)
      LIMIT 1`,
    [tx.reference, bookingId || null]
  );
  const booking = found.rows[0];
  if (!booking) return;

  // A later failed attempt on an already-paid booking is not the client's problem
  if (booking.payment_status === 'paid') return;

  await pool.query(
    `UPDATE public.bookings
        SET payment_status = 'unpaid', updated_at = NOW()
      WHERE id = $1 AND payment_status <> 'paid'`,
    [booking.id]
  );

  void notifyPaymentFailed(booking.id, tx.gateway_response || undefined);
}

// -------------------------------------------------------------
// POST /api/payments/initialize { bookingId, channel? }
// -------------------------------------------------------------
paymentsRouter.post('/initialize', async (req: Request, res: Response): Promise<void> => {
  const userId = authUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Please sign in again to pay' });
    return;
  }
  if (!paystackSecret()) {
    console.error('PAYSTACK_SECRET_KEY is not set');
    res.status(503).json({ error: 'Payments are not configured yet' });
    return;
  }

  const { bookingId, channel } = req.body || {};
  if (!bookingId) {
    res.status(400).json({ error: 'bookingId is required' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT b.id, b.user_id, b.booking_reference, b.total_amount, b.status, b.payment_status, u.email
         FROM public.bookings b
         JOIN public.users u ON u.id = b.user_id
        WHERE b.id::text = $1`,
      [String(bookingId)]
    );
    const booking = result.rows[0];
    if (!booking || booking.user_id !== userId) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    if (booking.payment_status === 'paid') {
      res.status(409).json({ error: 'This booking is already paid' });
      return;
    }
    if (booking.status === 'cancelled') {
      res.status(409).json({ error: 'This booking was cancelled' });
      return;
    }

    // New reference per attempt so a retry after an abandoned checkout is allowed
    const reference = `FSL-${booking.booking_reference}-${Date.now().toString(36)}`;
    const callback = callbackUrl(req);
    const data = await paystack('/transaction/initialize', {
      method: 'POST',
      body: {
        email: booking.email,
        amount: Math.round(Number(booking.total_amount) * 100), // kobo
        currency: 'NGN',
        reference,
        callback_url: callback,
        metadata: {
          booking_id: booking.id,
          booking_reference: booking.booking_reference,
          preferred_channel: channel,
          cancel_action: `${callback}?cancelled=1`,
        },
      },
    });

    await pool.query(
      `UPDATE public.bookings SET payment_reference = $2, payment_status = 'pending', updated_at = NOW() WHERE id = $1`,
      [booking.id, reference]
    );

    res.json({
      authorizationUrl: data.authorization_url,
      reference: data.reference || reference,
      callbackUrl: callback,
    });
  } catch (err: any) {
    console.error('Error initializing Paystack payment:', err);
    res.status(502).json({ error: 'Could not start payment: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/payments/verify/:reference
// -------------------------------------------------------------
paymentsRouter.get('/verify/:reference', async (req: Request, res: Response): Promise<void> => {
  const userId = authUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Please sign in again' });
    return;
  }
  if (!paystackSecret()) {
    res.status(503).json({ error: 'Payments are not configured yet' });
    return;
  }

  try {
    const owned = await pool.query(
      `SELECT id FROM public.bookings WHERE payment_reference = $1 AND user_id = $2`,
      [req.params.reference, userId]
    );
    if (owned.rows.length === 0) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }

    const tx = await paystack(`/transaction/verify/${encodeURIComponent(req.params.reference)}`);
    const outcome = await applySuccessfulCharge(tx);
    res.json({ paid: outcome.ok, status: tx.status, message: outcome.ok ? 'Payment confirmed' : outcome.reason });
  } catch (err: any) {
    console.error('Error verifying Paystack payment:', err);
    res.status(502).json({ error: 'Could not verify payment: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /api/payments/webhook - Paystack server-to-server events
// Safety net for when the app is closed before verify runs.
// -------------------------------------------------------------
paymentsRouter.post('/webhook', async (req: Request, res: Response): Promise<void> => {
  const secret = paystackSecret();
  const rawBody: Buffer | undefined = (req as any).rawBody;
  const signature = req.headers['x-paystack-signature'] as string | undefined;

  if (!secret || !rawBody || !signature) {
    res.sendStatus(400);
    return;
  }

  const expected = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.sendStatus(401);
    return;
  }

  try {
    const event = req.body?.event;
    if (event === 'charge.success') {
      await applySuccessfulCharge(req.body.data);
    } else if (event === 'charge.failed') {
      await handleFailedCharge(req.body.data);
    }
    res.sendStatus(200);
  } catch (err) {
    console.error('Error handling Paystack webhook:', err);
    // 500 makes Paystack retry the event
    res.sendStatus(500);
  }
});

// -------------------------------------------------------------
// GET /api/payments/callback - where Paystack sends the user after checkout.
// The app's WebView intercepts this URL; the page only shows if opened in a browser.
// -------------------------------------------------------------
paymentsRouter.get('/callback', (_req: Request, res: Response): void => {
  res.type('html').send(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
     <body style="font-family:system-ui;text-align:center;padding:48px 24px">
     <h2>Payment received</h2><p>You can return to the Full Speed Logistics app.</p></body>`
  );
});
