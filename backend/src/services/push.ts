import { cert, getApps, initializeApp, App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { pool } from '../db';

/**
 * Push notifications over FCM, which covers Android directly and iOS through
 * an APNs key uploaded to the Firebase project.
 *
 * Everything here is a no-op until FIREBASE_SERVICE_ACCOUNT is set, so the
 * service runs unchanged without credentials: in-app notifications and email
 * still go out, and nothing throws.
 */

let app: App | null = null;
let initialised = false;

function firebaseApp(): App | null {
  if (initialised) return app;
  initialised = true;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.warn('⚠️ FIREBASE_SERVICE_ACCOUNT not set. Push notifications are off.');
    return null;
  }

  try {
    // Accepts the service-account JSON itself, or that JSON base64-encoded,
    // which is easier to paste into a dashboard env var without newlines
    const json = raw.trim().startsWith('{')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf8');
    const credentials = JSON.parse(json);

    app = getApps().length
      ? getApps()[0]
      : initializeApp({ credential: cert(credentials) }, 'push');
    console.log('✅ Firebase push messaging ready');
  } catch (err) {
    console.error('❌ FIREBASE_SERVICE_ACCOUNT could not be parsed. Push is off.', err);
    app = null;
  }

  return app;
}

export const isPushConfigured = (): boolean => firebaseApp() !== null;

/** Records the device this user should be reached on. */
export async function registerDeviceToken(
  userId: string,
  token: string,
  platform: string
): Promise<void> {
  // A shared or resold phone keeps its token but changes hands, so the token
  // is the key and the owner is overwritten
  await pool.query(
    `INSERT INTO public.device_tokens (token, user_id, platform)
     VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           platform = EXCLUDED.platform,
           updated_at = NOW()`,
    [token, userId, platform || 'unknown']
  );
}

export async function removeDeviceToken(token: string): Promise<void> {
  await pool.query(`DELETE FROM public.device_tokens WHERE token = $1`, [token]);
}

/**
 * Pushes one notification to every device a user has registered. Never
 * throws: a push failure must not affect the email or the HTTP response.
 */
export async function sendPushToUser(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string> = {}
): Promise<void> {
  const instance = firebaseApp();
  if (!instance) return;

  try {
    const tokens = (
      await pool.query(`SELECT token FROM public.device_tokens WHERE user_id = $1`, [userId])
    ).rows.map((r) => r.token as string);

    if (tokens.length === 0) return;

    const response = await getMessaging(instance).sendEachForMulticast({
      tokens,
      notification: { title, body },
      data,
      android: { priority: 'high' },
      apns: { payload: { aps: { sound: 'default' } } },
    });

    // A token is rejected once the app is uninstalled; keeping it would mean
    // retrying a dead device on every notification forever
    const dead: string[] = [];
    response.responses.forEach((result, i) => {
      const code = result.error?.code;
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token' ||
        code === 'messaging/invalid-argument'
      ) {
        dead.push(tokens[i]);
      }
    });

    if (dead.length > 0) {
      await pool.query(`DELETE FROM public.device_tokens WHERE token = ANY($1)`, [dead]);
      console.log(`🧹 Dropped ${dead.length} dead push token(s)`);
    }

    if (response.failureCount > 0) {
      console.warn(`Push to ${userId}: ${response.successCount} sent, ${response.failureCount} failed`);
    }
  } catch (err) {
    console.error(`Failed to push to user ${userId}:`, err);
  }
}
