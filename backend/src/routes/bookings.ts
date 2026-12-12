import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../db';
import { withoutBookingMedia } from '../bookingMedia';
import { getInsurancePercentage, SUPPORT_PHONE } from '../settings';
import { notifyBookingCancelled } from '../services/bookingNotifications';

export const bookingsRouter = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'carpital_consult_super_secret_jwt_key_2026';

// Vehicle photos a client may attach to one booking. The app enforces the
// same cap; this is the backstop.
const MAX_VEHICLE_PHOTOS = 5;

/**
 * The signed-in user, taken only from a verified token.
 *
 * Never falls back to a user id in the body or query string: that is a claim
 * the caller makes about themselves, and trusting it let anyone read anyone
 * else's bookings by passing their id.
 */
function authUserId(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET) as {
      id?: string;
    };
    return decoded.id ?? null;
  } catch (_) {
    return null;
  }
}

// -------------------------------------------------------------
// GET /api/bookings/settings - Public pricing settings for clients
// -------------------------------------------------------------
bookingsRouter.get('/settings', async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ insurance_percentage: await getInsurancePercentage() });
  } catch (err: any) {
    console.error('Error fetching booking settings:', err);
    res.status(500).json({ error: 'Failed to fetch settings: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/bookings/pricing - Service tier prices for the booking wizard
// -------------------------------------------------------------
bookingsRouter.get('/pricing', async (_req: Request, res: Response): Promise<void> => {
  try {
    // Rows without a service_type are legacy vehicle-class entries the app
    // never offered, so they stay out of the wizard.
    const result = await pool.query(
      `SELECT id, service_type, name, description, base_price, enclosed_addon, insurance_rate
       FROM public.pricing_config
       WHERE service_type IS NOT NULL
       ORDER BY base_price ASC`
    );
    res.json(result.rows);
  } catch (err: any) {
    console.error('Error fetching pricing config:', err);
    res.status(500).json({ error: 'Failed to fetch pricing: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /api/bookings - Create new booking
// -------------------------------------------------------------
bookingsRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  const userId = authUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sign in to create a booking' });
    return;
  }
  const b = req.body;

  const pickupAddress = b.pickup_address || b.pickupAddress;
  const dropoffAddress = b.dropoff_address || b.dropoffAddress;
  const pickupLat = b.pickup_lat ?? b.pickupLat;
  const pickupLng = b.pickup_lng ?? b.pickupLng;
  const dropoffLat = b.dropoff_lat ?? b.dropoffLat;
  const dropoffLng = b.dropoff_lng ?? b.dropoffLng;
  const serviceType = b.service_type || b.serviceType || 'standard';
  const transportTier = b.transport_tier || b.transportTier || 'standard';
  const transportMode = b.transport_mode || b.transportMode || 'standard';
  let totalAmount = b.total_amount ?? b.totalAmount;
  const basePrice = b.base_price ?? b.basePrice ?? totalAmount;
  let insuranceFee = b.insurance_fee ?? b.insuranceFee ?? b.insuranceAmount ?? 0;
  const hasInsurance = !!(b.has_insurance ?? b.hasInsurance);
  const pickupDateTime = b.pickup_datetime || b.pickupDateTime;
  const documentPaths = b.document_paths || b.documentPaths || [];

  // Photos of the vehicle, optional, and never more than the app's limit of 5
  const rawVehiclePhotos = b.vehicle_photos ?? b.vehiclePhotos ?? [];
  const vehiclePhotos = (Array.isArray(rawVehiclePhotos) ? rawVehiclePhotos : [])
    .filter((p: unknown) => typeof p === 'string' && p.trim().length > 0)
    .slice(0, MAX_VEHICLE_PHOTOS);

  // Vehicle information (support both separate fields and vehicleDetails object)
  const vehicleDetails = b.vehicle_details || b.vehicleDetails || {};
  const vehicleType = b.vehicle_type || b.vehicleType || vehicleDetails.type || 'sedan';
  const vehicleMake = b.vehicle_make || b.vehicleMake || vehicleDetails.make || 'Vehicle';
  const vehicleModel = b.vehicle_model || b.vehicleModel || vehicleDetails.model || '';
  const vehicleYear = b.vehicle_year || b.vehicleYear || vehicleDetails.year || '2023';
  const vehicleColor = b.vehicle_color || b.vehicleColor || vehicleDetails.color || 'Silver';
  const vehicleVin = b.vehicle_vin || b.vehicleVin || vehicleDetails.vin || '';
  const vehicleValue = b.vehicle_value ?? b.vehicleValue ?? vehicleDetails.value ?? 0;

  if (!pickupAddress || !dropoffAddress || !totalAmount) {
    res.status(400).json({ error: 'Pickup, dropoff, and total amount are required' });
    return;
  }

  // Recompute insurance with the admin-configured percentage of vehicle worth
  if (hasInsurance && Number(vehicleValue) > 0) {
    try {
      const pct = await getInsurancePercentage();
      const serverFee = Math.round(Number(vehicleValue) * (pct / 100));
      totalAmount = Number(totalAmount) - Number(insuranceFee) + serverFee;
      insuranceFee = serverFee;
    } catch (err) {
      console.error('Error loading insurance percentage, using client fee:', err);
    }
  }

  // Generate unique booking reference: e.g. AM-847291
  const refNum = Math.floor(100000 + Math.random() * 900000);
  const bookingReference = `AM-${refNum}`;

  try {
    const result = await pool.query(
      `INSERT INTO public.bookings (
        user_id,
        booking_reference,
        pickup_address,
        dropoff_address,
        pickup_lat,
        pickup_lng,
        dropoff_lat,
        dropoff_lng,
        service_type,
        transport_tier,
        transport_mode,
        total_amount,
        base_price,
        insurance_fee,
        status,
        vehicle_type,
        vehicle_make,
        vehicle_model,
        vehicle_year,
        vehicle_color,
        vehicle_vin,
        vehicle_details,
        document_paths,
        vehicle_photos,
        has_insurance,
        insurance_amount,
        pickup_datetime,
        vehicle_value
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'pending',
        $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27
      )
      RETURNING *`,
      [
        userId || null,
        bookingReference,
        pickupAddress,
        dropoffAddress,
        pickupLat || null,
        pickupLng || null,
        dropoffLat || null,
        dropoffLng || null,
        serviceType,
        transportTier,
        transportMode,
        totalAmount,
        basePrice,
        insuranceFee,
        vehicleType,
        vehicleMake,
        vehicleModel,
        vehicleYear,
        vehicleColor,
        vehicleVin,
        JSON.stringify(vehicleDetails),
        JSON.stringify(documentPaths),
        JSON.stringify(vehiclePhotos),
        hasInsurance,
        insuranceFee,
        pickupDateTime || null,
        vehicleValue,
      ]
    );

    res.status(201).json({
      success: true,
      booking: result.rows[0],
    });
  } catch (err: any) {
    console.error('Error creating booking:', err);
    res.status(500).json({ error: 'Failed to create booking: ' + err.message });
  }
});

/**
 * Gives the client dispatch's number in place of the driver's.
 *
 * A client who can ring the driver directly will, mid-journey, and that takes
 * the driver's attention off the road. Dispatch can reach the driver safely,
 * so every client-facing route hands back the support line under the same
 * field the app already reads. Only set once a driver is actually assigned,
 * so the app's "driver assigned" checks keep working.
 */
function withDispatchPhone<T extends Record<string, any>>(row: T): T {
  if (!row) return row;
  return { ...row, driver_phone: row.driver_id ? SUPPORT_PHONE : null };
}

// -------------------------------------------------------------
// GET /api/bookings - List user bookings
// -------------------------------------------------------------
bookingsRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  const userId = authUserId(req);
  // Without this the query ran with no WHERE clause and returned every
  // booking in the database - names, phone numbers and addresses included.
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    let query = `
      SELECT b.*, 
             d.first_name as driver_first_name, 
             d.last_name as driver_last_name, 
             d.vehicle_type as driver_vehicle_type,
             d.vehicle_plate as driver_vehicle_plate
      FROM public.bookings b
      LEFT JOIN public.users d ON b.driver_id = d.id
    `;
    const params: any[] = [userId];
    query += ` WHERE b.user_id = $1 ORDER BY b.created_at DESC`;

    const result = await pool.query(query, params);
    // The signature stays: the Handover POD shows it from this list
    res.json(
      result.rows.map((row) =>
        withDispatchPhone(withoutBookingMedia(row, ['client_signature_url']))
      )
    );
  } catch (err: any) {
    console.error('Error fetching bookings:', err);
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

// -------------------------------------------------------------
// GET /api/bookings/:id - Get booking detail
// -------------------------------------------------------------
bookingsRouter.get('/:id', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const userId = authUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT b.*, 
              d.first_name as driver_first_name, 
              d.last_name as driver_last_name, 
              d.vehicle_type as driver_vehicle_type,
              d.vehicle_plate as driver_vehicle_plate,
              u.first_name as user_first_name,
              u.last_name as user_last_name,
              u.phone as user_phone
       FROM public.bookings b
       LEFT JOIN public.users d ON b.driver_id = d.id
       LEFT JOIN public.users u ON b.user_id = u.id
       WHERE b.id::text = $1 OR b.booking_reference = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    // Someone else's booking is not theirs to read. 404 rather than 403, so
    // the endpoint doesn't confirm which booking references exist.
    if (result.rows[0].user_id !== userId) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    res.json(withDispatchPhone(result.rows[0]));
  } catch (err: any) {
    console.error('Error fetching booking:', err);
    res.status(500).json({ error: 'Failed to fetch booking details' });
  }
});

// -------------------------------------------------------------
// POST /api/bookings/:id/cancel - Cancel booking
// -------------------------------------------------------------
bookingsRouter.post('/:id/cancel', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const userId = authUserId(req);
  // Only the person who made the booking may cancel it.
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  // Set when the app abandons an unpaid checkout; never cancel a paid booking that way
  const onlyIfUnpaid = req.body?.onlyIfUnpaid === true;

  try {
    const result = await pool.query(
      `UPDATE public.bookings 
       SET status = 'cancelled', updated_at = NOW() 
       WHERE (id::text = $1 OR booking_reference = $1) AND status = 'pending'
         AND user_id = $3
         AND ($2::boolean = false OR COALESCE(payment_status, 'unpaid') <> 'paid')
       RETURNING *`,
      [id, onlyIfUnpaid, userId]
    );

    if (result.rows.length === 0) {
      res.status(400).json({ error: 'Booking cannot be cancelled (must be in pending state)' });
      return;
    }

    // Backing out of checkout drops the draft booking behind the scenes; only
    // a cancellation the client actually asked for is worth telling them about
    if (!onlyIfUnpaid) void notifyBookingCancelled(result.rows[0].id);

    res.json({ success: true, booking: result.rows[0] });
  } catch (err: any) {
    console.error('Error cancelling booking:', err);
    res.status(500).json({ error: 'Failed to cancel booking' });
  }
});
