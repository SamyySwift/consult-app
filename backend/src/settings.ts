import { pool } from './db';

export const DEFAULT_INSURANCE_PERCENTAGE = 1.5;

/**
 * The number clients are given for anything to do with a trip in progress.
 *
 * Drivers' own numbers are never sent to a client: a client who can ring the
 * driver directly will, mid-journey, and that pulls the driver's attention off
 * the road. Everything goes through dispatch instead, which can reach the
 * driver safely. Admin and driver-facing routes still see the real number.
 */
export const SUPPORT_PHONE = '+234 909 610 2602';

export async function getInsurancePercentage(): Promise<number> {
  const result = await pool.query(
    "SELECT value FROM public.app_settings WHERE key = 'insurance_percentage'"
  );
  const pct = parseFloat(result.rows[0]?.value);
  return Number.isFinite(pct) && pct >= 0 ? pct : DEFAULT_INSURANCE_PERCENTAGE;
}

export async function setInsurancePercentage(pct: number): Promise<void> {
  await pool.query(
    `INSERT INTO public.app_settings (key, value, updated_at)
     VALUES ('insurance_percentage', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [String(pct)]
  );
}
