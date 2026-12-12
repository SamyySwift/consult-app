import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../db';
import { registerDeviceToken, removeDeviceToken } from '../services/push';

export const notificationsRouter = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'carpital_consult_super_secret_jwt_key_2026';

// The client app only ever renders a bell-sized list, and egress is billed per GB.
const MAX_ROWS = 100;

/**
 * Notifications are private, so the user is taken from the token alone — never
 * from the body or query, which a caller could set to someone else's id.
 * Responds 401 and returns null when there's no valid token.
 */
function requireUserId(req: Request, res: Response): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      return (jwt.verify(header.slice(7), JWT_SECRET) as { id: string }).id;
    } catch (_) {
      // Fall through to the 401 below.
    }
  }
  res.status(401).json({ error: 'Authentication required' });
  return null;
}

// -------------------------------------------------------------
// POST /api/notifications/device - Register this phone for push
// -------------------------------------------------------------
notificationsRouter.post('/device', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const platform = typeof req.body?.platform === 'string' ? req.body.platform.trim() : 'unknown';

  if (!token) {
    res.status(400).json({ error: 'token is required' });
    return;
  }

  try {
    await registerDeviceToken(userId, token, platform);
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error registering device token:', err);
    res.status(500).json({ error: 'Failed to register device' });
  }
});

// -------------------------------------------------------------
// DELETE /api/notifications/device - Stop pushing to this phone, on sign-out
// -------------------------------------------------------------
notificationsRouter.delete('/device', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    res.status(400).json({ error: 'token is required' });
    return;
  }

  try {
    await removeDeviceToken(token);
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error removing device token:', err);
    res.status(500).json({ error: 'Failed to remove device' });
  }
});

// -------------------------------------------------------------
// GET /api/notifications - The signed-in user's notifications, newest first
// -------------------------------------------------------------
notificationsRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  try {
    const result = await pool.query(
      `SELECT id, user_id, booking_id, title, body, type, is_read, created_at
       FROM public.notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, MAX_ROWS]
    );
    res.json(result.rows);
  } catch (err: any) {
    console.error('Error fetching notifications:', err);
    res.status(500).json({ error: 'Failed to fetch notifications: ' + err.message });
  }
});

// -------------------------------------------------------------
// PATCH /api/notifications/read-all - Mark every notification read
// -------------------------------------------------------------
notificationsRouter.patch('/read-all', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  try {
    const result = await pool.query(
      `UPDATE public.notifications SET is_read = TRUE
       WHERE user_id = $1 AND is_read = FALSE`,
      [userId]
    );
    res.json({ success: true, updated: result.rowCount ?? 0 });
  } catch (err: any) {
    console.error('Error marking all notifications read:', err);
    res.status(500).json({ error: 'Failed to mark notifications read: ' + err.message });
  }
});

// -------------------------------------------------------------
// PATCH /api/notifications/:id/read - Mark one notification read
// -------------------------------------------------------------
notificationsRouter.patch('/:id/read', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  try {
    // Scoping the update by user_id means someone else's id simply matches nothing.
    const result = await pool.query(
      `UPDATE public.notifications SET is_read = TRUE
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [req.params.id, userId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    res.json({ success: true });
  } catch (err: any) {
    // A malformed UUID makes Postgres throw rather than return zero rows.
    console.error('Error marking notification read:', err);
    res.status(400).json({ error: 'Invalid notification id' });
  }
});

// -------------------------------------------------------------
// DELETE /api/notifications - Clear the user's notifications
// -------------------------------------------------------------
notificationsRouter.delete('/', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  try {
    const result = await pool.query(
      `DELETE FROM public.notifications WHERE user_id = $1`,
      [userId]
    );
    res.json({ success: true, deleted: result.rowCount ?? 0 });
  } catch (err: any) {
    console.error('Error clearing notifications:', err);
    res.status(500).json({ error: 'Failed to clear notifications: ' + err.message });
  }
});

// -------------------------------------------------------------
// DELETE /api/notifications/:id - Delete one notification
// -------------------------------------------------------------
notificationsRouter.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  try {
    const result = await pool.query(
      `DELETE FROM public.notifications
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [req.params.id, userId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting notification:', err);
    res.status(400).json({ error: 'Invalid notification id' });
  }
});
