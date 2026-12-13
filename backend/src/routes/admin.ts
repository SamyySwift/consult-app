import { Router, Request, Response } from 'express';
import { pool } from '../db';
import { BOOKING_MEDIA_COLUMNS, withoutBookingMedia } from '../bookingMedia';
import { OPEN_BOOKING_STATUSES } from '../bookingScope';
import {
  notifyBookingStatus,
  notifyDriverAssignment,
  notifyDriverUnassigned,
  notifyBookingCancelled,
  notifyOrderCreated,
} from '../services/bookingNotifications';
import { getInsurancePercentage, setInsurancePercentage } from '../settings';
import { buildOrderDocument } from '../services/orderDocument';
import { renderOrderPdf } from '../services/orderPdf';
import { lookupPlace, searchPlaces } from '../services/places';
import { expensesRouter } from './expenses';

export const adminRouter = Router();

// Expenses, expense categories and the fleet
adminRouter.use(expensesRouter);

// -------------------------------------------------------------
// GET /api/admin/bookings - List all bookings for admin command center
// -------------------------------------------------------------
adminRouter.get('/bookings', async (req: Request, res: Response): Promise<void> => {
  const openOnly = req.query.scope === 'open';

  try {
    const result = await pool.query(`
      SELECT 
        b.*,
        u.first_name as client_first_name,
        u.last_name as client_last_name,
        u.email as client_email,
        u.phone as client_phone,
        d.first_name as driver_first_name,
        d.last_name as driver_last_name,
        d.phone as driver_phone,
        d.vehicle_type as driver_assigned_vehicle_type,
        d.vehicle_plate as driver_assigned_vehicle_plate,
        d.rating as driver_rating
      FROM public.bookings b
      LEFT JOIN public.users u ON b.user_id = u.id
      LEFT JOIN public.users d ON b.driver_id = d.id
      ${openOnly ? 'WHERE b.status = ANY($1)' : ''}
      ORDER BY b.created_at DESC
    `, openOnly ? [OPEN_BOOKING_STATUSES] : []);

    // Format response to provide both direct joined columns and nested client/driver objects
    const formatted = result.rows.map(row => {
      // A job the admin entered has no users row to join, so its contact
      // details live on the booking
      const clientFullName =
        [row.client_first_name, row.client_last_name].filter(Boolean).join(' ') ||
        row.contact_name ||
        'Direct Client';
      const driverFullName = [row.driver_first_name, row.driver_last_name].filter(Boolean).join(' ') || (row.driver_id ? 'Assigned Driver' : 'Unassigned');

      return {
        ...withoutBookingMedia(row),
        client: {
          full_name: clientFullName,
          email: row.client_email || row.contact_email || '',
          phone: row.client_phone || row.contact_phone || '',
        },
        driver: row.driver_id ? {
          id: row.driver_id,
          full_name: driverFullName,
          phone: row.driver_phone || '',
          vehicle_plate: row.driver_assigned_vehicle_plate || '',
        } : null,
      };
    });

    res.json(formatted);
  } catch (err: any) {
    console.error('Error fetching admin bookings:', err);
    res.status(500).json({ error: 'Failed to fetch bookings: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/admin/bookings/:id/order.pdf - The client's order as a PDF, for
// staff to download and send on. Same document as the confirmation email.
// -------------------------------------------------------------
adminRouter.get('/bookings/:id/order.pdf', async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(
      `SELECT b.*, d.first_name AS driver_first_name, d.last_name AS driver_last_name,
              d.phone AS driver_phone,
              u.first_name AS client_first_name, u.last_name AS client_last_name
         FROM public.bookings b
         LEFT JOIN public.users d ON d.id = b.driver_id
         LEFT JOIN public.users u ON u.id = b.user_id
        WHERE b.id::text = $1 OR b.booking_reference = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const doc = buildOrderDocument(result.rows[0]);
    const pdf = await renderOrderPdf(doc);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', pdf.length);
    // `attachment` so the browser saves it instead of opening a viewer tab
    res.setHeader('Content-Disposition', `attachment; filename="order-${doc.reference}.pdf"`);
    res.send(pdf);
  } catch (err: any) {
    console.error('Error building the order PDF:', err);
    res.status(500).json({ error: 'Failed to build the order PDF' });
  }
});

// -------------------------------------------------------------
// GET /api/admin/bookings/:id/media - Pickup photos, voice note and signature
// for one booking, which the list leaves out
// -------------------------------------------------------------
adminRouter.get('/bookings/:id/media', async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(
      `SELECT ${BOOKING_MEDIA_COLUMNS.join(', ')}, document_paths FROM public.bookings
       WHERE id::text = $1 OR booking_reference = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    res.json(result.rows[0]);
  } catch (err: any) {
    console.error('Error fetching booking media:', err);
    res.status(500).json({ error: 'Failed to fetch booking media' });
  }
});

// -------------------------------------------------------------
// POST /api/admin/bookings - Enter a job by hand, for a client who phoned in
// or walked up. Same shape as the client app's POST /api/bookings, plus the
// parts only an admin may set: the price, the driver, and payment already
// taken offline.
// -------------------------------------------------------------
const VEHICLE_TYPES = ['sedan', 'suv', 'truck', 'van', 'motorcycle'];
const SERVICE_TYPES = ['standard', 'express', 'whiteGlove'];
const TRANSPORT_MODES = ['open', 'enclosed'];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A non-negative number, or null when the value isn't one. */
const amount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const coordinate = (value: unknown, limit: number): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

const oneOf = (value: unknown, allowed: string[], fallback: string): string => {
  const v = text(value);
  return allowed.includes(v) ? v : fallback;
};

/** A reference no booking holds yet; the column is unique. */
async function freeBookingReference(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = `AM-${Math.floor(100000 + Math.random() * 900000)}`;
    const taken = await pool.query('SELECT 1 FROM public.bookings WHERE booking_reference = $1', [
      reference,
    ]);
    if (taken.rowCount === 0) return reference;
  }
  return `AM-${Date.now().toString().slice(-6)}`;
}

adminRouter.post('/bookings', async (req: Request, res: Response): Promise<void> => {
  const b = req.body ?? {};

  // Either an account the booking belongs to, or the contact details of
  // someone with no account at all
  const userId = text(b.userId ?? b.user_id) || null;
  const contactName = text(b.contactName ?? b.contact_name);
  const contactPhone = text(b.contactPhone ?? b.contact_phone);
  const contactEmail = text(b.contactEmail ?? b.contact_email);

  const pickupAddress = text(b.pickupAddress ?? b.pickup_address);
  const dropoffAddress = text(b.dropoffAddress ?? b.dropoff_address);
  const pickupLat = coordinate(b.pickupLat ?? b.pickup_lat, 90);
  const pickupLng = coordinate(b.pickupLng ?? b.pickup_lng, 180);
  const dropoffLat = coordinate(b.dropoffLat ?? b.dropoff_lat, 90);
  const dropoffLng = coordinate(b.dropoffLng ?? b.dropoff_lng, 180);
  const pickupDateTime = text(b.pickupDateTime ?? b.pickup_datetime) || null;

  const serviceType = oneOf(b.serviceType ?? b.service_type, SERVICE_TYPES, 'standard');
  const transportMode = oneOf(b.transportMode ?? b.transport_mode, TRANSPORT_MODES, 'open');
  const vehicleType = oneOf(b.vehicleType ?? b.vehicle_type, VEHICLE_TYPES, 'sedan');
  const vehicleMake = text(b.vehicleMake ?? b.vehicle_make) || 'Vehicle';
  const vehicleModel = text(b.vehicleModel ?? b.vehicle_model);
  const vehicleYear = text(b.vehicleYear ?? b.vehicle_year);
  const vehicleColor = text(b.vehicleColor ?? b.vehicle_color);
  const vehicleVin = text(b.vehicleVin ?? b.vehicle_vin);
  const vehicleValue = amount(b.vehicleValue ?? b.vehicle_value) ?? 0;

  const hasInsurance = !!(b.hasInsurance ?? b.has_insurance);
  const basePrice = amount(b.basePrice ?? b.base_price) ?? 0;
  let insuranceFee = amount(b.insuranceFee ?? b.insurance_fee) ?? 0;
  let totalAmount = amount(b.totalAmount ?? b.total_amount);

  const driverId = text(b.driverId ?? b.driver_id) || null;
  const documentPaths = Array.isArray(b.documentPaths ?? b.document_paths)
    ? (b.documentPaths ?? b.document_paths).filter((d: unknown) => typeof d === 'string')
    : [];

  // Admins take payment by cash, transfer or POS before the app ever sees it
  const paid = text(b.paymentStatus ?? b.payment_status) === 'paid';
  const paymentChannel = text(b.paymentChannel ?? b.payment_channel) || null;

  if (!pickupAddress || !dropoffAddress) {
    res.status(400).json({ error: 'Pickup and drop-off addresses are required' });
    return;
  }
  if (!userId && !contactName) {
    res.status(400).json({ error: 'Choose a registered client, or enter the client\'s name' });
    return;
  }
  if (totalAmount === null) {
    res.status(400).json({ error: 'A total amount is required' });
    return;
  }
  if (pickupDateTime && Number.isNaN(Date.parse(pickupDateTime))) {
    res.status(400).json({ error: 'The pickup date and time could not be read' });
    return;
  }

  if (!hasInsurance) {
    insuranceFee = 0;
  } else if (vehicleValue > 0) {
    // Insurance is the admin-configured percentage of the vehicle's worth,
    // exactly as it is for a booking made in the client app
    try {
      const pct = await getInsurancePercentage();
      const serverFee = Math.round(vehicleValue * (pct / 100));
      totalAmount = Math.max(0, totalAmount - insuranceFee + serverFee);
      insuranceFee = serverFee;
    } catch (err) {
      console.error('Error loading insurance percentage, using the fee as sent:', err);
    }
  }

  try {
    // Checked up front so a stale list gives a clear answer rather than a
    // foreign key error
    if (userId) {
      const client = await pool.query('SELECT id FROM public.users WHERE id::text = $1', [userId]);
      if (client.rowCount === 0) {
        res.status(400).json({ error: 'That client no longer exists' });
        return;
      }
    }
    if (driverId) {
      const driver = await pool.query(
        "SELECT id FROM public.users WHERE id::text = $1 AND role = 'driver'",
        [driverId]
      );
      if (driver.rowCount === 0) {
        res.status(400).json({ error: 'That driver no longer exists' });
        return;
      }
    }

    const now = new Date();
    const result = await pool.query(
      `INSERT INTO public.bookings (
        user_id, booking_reference, created_by_admin,
        contact_name, contact_phone, contact_email,
        pickup_address, dropoff_address,
        pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, pickup_datetime,
        service_type, transport_tier, transport_mode,
        base_price, insurance_fee, insurance_amount, has_insurance, total_amount,
        vehicle_type, vehicle_make, vehicle_model, vehicle_year, vehicle_color,
        vehicle_vin, vehicle_value, vehicle_details, document_paths,
        status, driver_id, assigned_at,
        payment_status, payment_channel, paid_at
      ) VALUES (
        $1, $2, TRUE, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13, $14,
        $15, $16, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27,
        $28, $29, $30, $31, $32, $33
      )
      RETURNING *`,
      [
        userId,
        await freeBookingReference(),
        contactName || null,
        contactPhone || null,
        contactEmail || null,
        pickupAddress,
        dropoffAddress,
        pickupLat,
        pickupLng,
        dropoffLat,
        dropoffLng,
        pickupDateTime,
        serviceType,
        transportMode,
        basePrice,
        insuranceFee,
        hasInsurance,
        totalAmount,
        vehicleType,
        vehicleMake,
        vehicleModel,
        vehicleYear,
        vehicleColor,
        vehicleVin,
        vehicleValue,
        JSON.stringify({
          type: vehicleType,
          make: vehicleMake,
          model: vehicleModel,
          year: vehicleYear,
          color: vehicleColor,
          vin: vehicleVin,
          value: vehicleValue,
        }),
        JSON.stringify(documentPaths),
        driverId ? 'assigned' : 'pending',
        driverId,
        driverId ? now : null,
        paid ? 'paid' : 'unpaid',
        paymentChannel,
        paid ? now : null,
      ]
    );

    const booking = result.rows[0];

    if (driverId) {
      void notifyDriverAssignment(driverId, booking.id);
    }
    // The client gets the whole order in writing — the same document staff can
    // download as a PDF — rather than a one-line status note. Sent whether or
    // not a driver is on it yet, and whether or not they have an account.
    void notifyOrderCreated(booking.id);

    res.status(201).json({ success: true, booking });
  } catch (err: any) {
    console.error('Error creating admin booking:', err);
    res.status(500).json({ error: 'Failed to create the job: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/admin/clients - Registered clients, for the job form's picker.
// Includes clients who have never booked, whom the bookings list can't show.
// -------------------------------------------------------------
adminRouter.get('/clients', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.first_name, u.last_name, u.email, u.phone, u.created_at,
             COUNT(b.id) AS booking_count,
             MAX(b.created_at) AS last_booking_at
      FROM public.users u
      LEFT JOIN public.bookings b ON b.user_id = u.id
      WHERE COALESCE(u.role, 'client') = 'client'
      GROUP BY u.id
      ORDER BY MAX(b.created_at) DESC NULLS LAST, u.created_at DESC
    `);

    res.json(
      result.rows.map((c) => ({
        id: c.id,
        full_name: `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Client',
        email: c.email || '',
        phone: c.phone || '',
        booking_count: Number(c.booking_count) || 0,
        last_booking_at: c.last_booking_at,
      }))
    );
  } catch (err: any) {
    console.error('Error fetching clients:', err);
    res.status(500).json({ error: 'Failed to fetch clients: ' + err.message });
  }
});

// -------------------------------------------------------------
// Address search for the job form. The apps' /api/maps routes need a client
// JWT, which the dashboard has none of, so they go through here instead.
// Pass the same `session` to both calls: Google bills them as one lookup.
// -------------------------------------------------------------
adminRouter.get('/places', async (req: Request, res: Response): Promise<void> => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const session = typeof req.query.session === 'string' ? req.query.session : undefined;

  const result = await searchPlaces(q, session);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(result.value);
});

adminRouter.get('/places/:id', async (req: Request, res: Response): Promise<void> => {
  const session = typeof req.query.session === 'string' ? req.query.session : undefined;

  const result = await lookupPlace(req.params.id, session);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(result.value);
});

// -------------------------------------------------------------
// GET /api/admin/drivers - List all registered drivers
// -------------------------------------------------------------
adminRouter.get('/drivers', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`
      SELECT 
        id, 
        first_name, 
        last_name, 
        email, 
        phone, 
        license_number, 
        vehicle_type, 
        vehicle_plate, 
        is_online, 
        rating, 
        total_trips,
        current_lat,
        current_lng,
        created_at,
        partner_id,
        (SELECT name FROM public.partners p WHERE p.id = users.partner_id) AS partner_name
      FROM public.users
      WHERE role = 'driver'
      ORDER BY created_at DESC
    `);

    const formatted = result.rows.map(d => ({
      ...d,
      full_name: `${d.first_name || ''} ${d.last_name || ''}`.trim() || 'Driver',
      rating: parseFloat(d.rating || '5.0'),
    }));

    res.json(formatted);
  } catch (err: any) {
    console.error('Error fetching drivers:', err);
    res.status(500).json({ error: 'Failed to fetch drivers: ' + err.message });
  }
});

// -------------------------------------------------------------
// Partners - companies drivers work for. Deactivated rather than deleted,
// so drivers linked to a partner keep their company.
// -------------------------------------------------------------
const PARTNER_TEXT_FIELDS = [
  'name',
  'contact_name',
  'contact_phone',
  'contact_email',
  'address',
  'registration_number',
  'notes',
] as const;

function readPartnerFields(body: any): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const key of PARTNER_TEXT_FIELDS) {
    if (typeof body[key] === 'string') fields[key] = body[key].trim();
  }
  return fields;
}

// GET /api/admin/partners - All partners with their driver counts
adminRouter.get('/partners', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`
      SELECT p.*, COUNT(u.id)::int AS driver_count
      FROM public.partners p
      LEFT JOIN public.users u ON u.partner_id = p.id AND u.role = 'driver'
      GROUP BY p.id
      ORDER BY p.is_active DESC, p.name ASC
    `);
    res.json(result.rows);
  } catch (err: any) {
    console.error('Error fetching partners:', err);
    res.status(500).json({ error: 'Failed to fetch partners: ' + err.message });
  }
});

// POST /api/admin/partners - Add a partner
adminRouter.post('/partners', async (req: Request, res: Response): Promise<void> => {
  const fields = readPartnerFields(req.body);
  if (!fields.name) {
    res.status(400).json({ error: 'Company name is required' });
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO public.partners
        (name, contact_name, contact_phone, contact_email, address, registration_number, notes, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *, 0 AS driver_count`,
      [
        fields.name,
        fields.contact_name ?? '',
        fields.contact_phone ?? '',
        fields.contact_email ?? '',
        fields.address ?? '',
        fields.registration_number ?? '',
        fields.notes ?? '',
        req.body.is_active !== false,
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (err: any) {
    console.error('Error creating partner:', err);
    res.status(500).json({ error: 'Failed to create partner: ' + err.message });
  }
});

// PUT /api/admin/partners/:id - Edit a partner's details or active status
adminRouter.put('/partners/:id', async (req: Request, res: Response): Promise<void> => {
  const fields = readPartnerFields(req.body);
  if ('name' in fields && !fields.name) {
    res.status(400).json({ error: 'Company name cannot be empty' });
    return;
  }

  const sets: string[] = [];
  const values: any[] = [];
  for (const [key, value] of Object.entries(fields)) {
    values.push(value);
    sets.push(`${key} = $${values.length}`);
  }
  if (typeof req.body.is_active === 'boolean') {
    values.push(req.body.is_active);
    sets.push(`is_active = $${values.length}`);
  }
  if (sets.length === 0) {
    res.status(400).json({ error: 'Nothing to update' });
    return;
  }

  values.push(req.params.id);
  try {
    const result = await pool.query(
      `UPDATE public.partners SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id::text = $${values.length}
       RETURNING *, (SELECT COUNT(*)::int FROM public.users u
                     WHERE u.partner_id = partners.id AND u.role = 'driver') AS driver_count`,
      values
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Partner not found' });
      return;
    }
    res.json(result.rows[0]);
  } catch (err: any) {
    console.error('Error updating partner:', err);
    res.status(500).json({ error: 'Failed to update partner: ' + err.message });
  }
});

// GET /api/admin/partners/:id/drivers - Drivers working for a partner
adminRouter.get('/partners/:id/drivers', async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(
      `SELECT id, first_name, last_name, email, phone, vehicle_type, vehicle_plate,
              is_online, is_verified, total_trips, created_at
       FROM public.users
       WHERE role = 'driver' AND partner_id::text = $1
       ORDER BY first_name ASC`,
      [req.params.id]
    );
    res.json(
      result.rows.map((d) => ({
        ...d,
        full_name: `${d.first_name || ''} ${d.last_name || ''}`.trim() || 'Driver',
      }))
    );
  } catch (err: any) {
    console.error('Error fetching partner drivers:', err);
    res.status(500).json({ error: 'Failed to fetch partner drivers: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /api/admin/assign-driver - Assign or Reassign Driver to Booking
// -------------------------------------------------------------
adminRouter.post('/assign-driver', async (req: Request, res: Response): Promise<void> => {
  const { bookingId, driverId } = req.body;

  if (!bookingId || !driverId) {
    res.status(400).json({ error: 'bookingId and driverId are required' });
    return;
  }

  try {
    // Read the current holder before overwriting it: they need telling the
    // job is no longer theirs
    const before = await pool.query(
      `SELECT driver_id FROM public.bookings WHERE id::text = $1 OR booking_reference = $1`,
      [bookingId]
    );
    const previousDriverId = before.rows[0]?.driver_id ?? null;

    const result = await pool.query(
      `UPDATE public.bookings 
       SET driver_id = $1, 
           status = 'assigned', 
           assigned_at = NOW(), 
           updated_at = NOW() 
       WHERE id::text = $2 OR booking_reference = $2
       RETURNING *`,
      [driverId, bookingId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    const booking = result.rows[0];

    if (previousDriverId && previousDriverId !== driverId) {
      void notifyDriverUnassigned(previousDriverId, booking.id);
    }

    void notifyDriverAssignment(driverId, booking.id);
    void notifyBookingStatus(booking.id, booking.status);

    res.json({ success: true, booking: result.rows[0] });
  } catch (err: any) {
    console.error('Error assigning driver:', err);
    res.status(500).json({ error: 'Failed to assign driver: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /api/admin/bookings/:id/status - Update booking status from admin
// -------------------------------------------------------------
adminRouter.post('/bookings/:id/status', async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { status } = req.body;

  if (!status) {
    res.status(400).json({ error: 'Status is required' });
    return;
  }

  try {
    let updateFields = `status = $1, updated_at = NOW()`;
    if (status === 'pickedUp' || status === 'picked_up') {
      updateFields += `, picked_up_at = NOW()`;
    }
    if (status === 'completed' || status === 'delivered') {
      updateFields += `, completed_at = NOW()`;
    }

    const result = await pool.query(
      `UPDATE public.bookings SET ${updateFields} WHERE id::text = $2 OR booking_reference = $2 RETURNING *`,
      [status, id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Booking not found' });
      return;
    }

    if (status === 'cancelled') {
      void notifyBookingCancelled(result.rows[0].id);
    } else {
      void notifyBookingStatus(result.rows[0].id, result.rows[0].status);
    }

    res.json({ success: true, booking: result.rows[0] });
  } catch (err: any) {
    console.error('Error updating booking status:', err);
    res.status(500).json({ error: 'Failed to update booking status: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/admin/pricing - Get pricing configuration
// -------------------------------------------------------------
adminRouter.get('/pricing', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query('SELECT * FROM public.pricing_config ORDER BY id ASC');
    res.json(result.rows);
  } catch (err: any) {
    console.error('Error fetching pricing config:', err);
    res.status(500).json({ error: 'Failed to fetch pricing config: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /api/admin/pricing - Save pricing configuration
// -------------------------------------------------------------
adminRouter.post('/pricing', async (req: Request, res: Response): Promise<void> => {
  const items = Array.isArray(req.body) ? req.body : [req.body];

  try {
    for (const item of items) {
      if (item.id) {
        await pool.query(
          `UPDATE public.pricing_config 
           SET base_price = $1, enclosed_addon = $2, insurance_rate = COALESCE($3, insurance_rate), updated_at = NOW()
           WHERE id = $4`,
          [item.base_price, item.enclosed_addon, item.insurance_rate ?? null, item.id]
        );
      }
    }

    const updated = await pool.query('SELECT * FROM public.pricing_config ORDER BY id ASC');
    res.json({ success: true, pricing: updated.rows });
  } catch (err: any) {
    console.error('Error saving pricing:', err);
    res.status(500).json({ error: 'Failed to save pricing: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/admin/settings/insurance - Get insurance percentage
// -------------------------------------------------------------
adminRouter.get('/settings/insurance', async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ insurance_percentage: await getInsurancePercentage() });
  } catch (err: any) {
    console.error('Error fetching insurance settings:', err);
    res.status(500).json({ error: 'Failed to fetch insurance settings: ' + err.message });
  }
});

// -------------------------------------------------------------
// POST /api/admin/settings/insurance - Save insurance percentage
// -------------------------------------------------------------
adminRouter.post('/settings/insurance', async (req: Request, res: Response): Promise<void> => {
  const pct = Number(req.body.insurance_percentage);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    res.status(400).json({ error: 'Insurance percentage must be a number between 0 and 100' });
    return;
  }

  try {
    await setInsurancePercentage(pct);
    res.json({ success: true, insurance_percentage: pct });
  } catch (err: any) {
    console.error('Error saving insurance settings:', err);
    res.status(500).json({ error: 'Failed to save insurance settings: ' + err.message });
  }
});

// -------------------------------------------------------------
// GET /api/admin/stats - Overview metrics
// -------------------------------------------------------------
adminRouter.get('/stats', async (_req: Request, res: Response): Promise<void> => {
  try {
    const totalRes = await pool.query('SELECT COUNT(*) FROM public.bookings');
    const pendingRes = await pool.query("SELECT COUNT(*) FROM public.bookings WHERE status = 'pending'");
    const activeRes = await pool.query("SELECT COUNT(*) FROM public.bookings WHERE status IN ('assigned', 'confirmed', 'pickedUp', 'picked_up', 'inTransit', 'in_transit')");
    const completedRes = await pool.query("SELECT COUNT(*) FROM public.bookings WHERE status IN ('completed', 'delivered')");
    const driversRes = await pool.query("SELECT COUNT(*) FROM public.users WHERE role = 'driver'");
    const revenueRes = await pool.query("SELECT COALESCE(SUM(total_amount), 0) as total FROM public.bookings WHERE status IN ('completed', 'delivered')");

    res.json({
      totalBookings: parseInt(totalRes.rows[0].count, 10),
      pendingBookings: parseInt(pendingRes.rows[0].count, 10),
      activeBookings: parseInt(activeRes.rows[0].count, 10),
      completedBookings: parseInt(completedRes.rows[0].count, 10),
      totalDrivers: parseInt(driversRes.rows[0].count, 10),
      totalRevenue: parseFloat(revenueRes.rows[0].total),
    });
  } catch (err: any) {
    console.error('Error fetching admin stats:', err);
    res.status(500).json({ error: 'Failed to fetch admin stats: ' + err.message });
  }
});
