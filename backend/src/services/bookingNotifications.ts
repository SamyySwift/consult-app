import { SUPPORT_PHONE } from '../settings';
import { pool } from '../db';
import { sendBookingStatusEmail, sendOrderConfirmationEmail } from './email';
import { buildOrderDocument } from './orderDocument';
import { BRAND } from './emailLayout';
import { broadcastNotification } from '../realtime';
import { sendPushToUser } from './push';

/** Amounts are quoted in naira throughout. */
const naira = (value: unknown): string | undefined => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return undefined;
  return `NGN ${amount.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
};

/**
 * Who to email about a booking. A client who booked in the app has a user
 * row; a walk-in dispatch entered by hand has no account, only the contact
 * details typed onto the booking itself. Both must be reachable.
 */
async function clientContact(row: {
  user_id?: string | null;
  contact_email?: string | null;
  contact_name?: string | null;
}): Promise<{ email?: string; firstName?: string }> {
  const fallback = {
    email: row.contact_email || undefined,
    firstName: (row.contact_name || '').trim().split(/\s+/)[0] || undefined,
  };

  if (!row.user_id) return fallback;

  try {
    const res = await pool.query(
      `SELECT email, first_name FROM public.users WHERE id = $1`,
      [row.user_id]
    );
    const user = res.rows[0];
    if (!user) return fallback;
    return {
      email: user.email || fallback.email,
      firstName: user.first_name || fallback.firstName,
    };
  } catch (err) {
    console.error(`Failed to load client ${row.user_id} for an email:`, err);
    return fallback;
  }
}

/** The driver's name and phone, for the emails that should carry them. */
async function driverContact(
  driverId: string | null
): Promise<{ name?: string }> {
  if (!driverId) return {};
  try {
    const res = await pool.query(
      `SELECT first_name, last_name, phone FROM public.users WHERE id = $1`,
      [driverId]
    );
    const row = res.rows[0];
    if (!row) return {};
    const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
    // The driver's own number is deliberately not returned - see SUPPORT_PHONE.
    return { name: name || undefined };
  } catch (err) {
    console.error(`Failed to load driver ${driverId} for a status email:`, err);
    return {};
  }
}

// Statuses the client is emailed about. Keys are the DB status values; several
// routes write different spellings for the same state.
const STATUS_MESSAGES: Record<string, { subject: string; heading: string; body: string }> = {
  // Only reached for a job dispatch entered by hand: a booking made in the
  // app stays silent until payment clears, so an abandoned checkout never
  // promises a job that will not happen.
  pending: {
    subject: 'We have your booking',
    heading: 'Booking received',
    body: 'Your vehicle transport booking has been created. We will let you know as soon as a driver is assigned.',
  },
  assigned: {
    subject: 'A driver has been assigned',
    heading: 'Driver assigned',
    body: 'A driver has been assigned to your booking and will contact you before pickup.',
  },
  confirmed: {
    subject: 'Your driver is on the way',
    heading: 'Driver on the way',
    body: 'Your driver has accepted the job and is on the way to the pickup address.',
  },
  pickedUp: {
    subject: 'Your vehicle has been picked up',
    heading: 'Vehicle picked up',
    body: 'Your driver has collected your vehicle and it is now in our care.',
  },
  inTransit: {
    subject: 'Your vehicle is on its way',
    heading: 'In transit',
    body: 'Your vehicle is on its way to the delivery address.',
  },
  outForDelivery: {
    subject: 'Your vehicle is almost there',
    heading: 'Out for delivery',
    body: 'Your vehicle is nearly at the delivery address.',
  },
  completed: {
    subject: 'Your vehicle has been delivered',
    heading: 'Delivered',
    body: `Your vehicle has been delivered. Thank you for choosing ${BRAND.name}.`,
  },
};

const STATUS_ALIASES: Record<string, string> = {
  picked_up: 'pickedUp',
  in_transit: 'inTransit',
  out_for_delivery: 'outForDelivery',
  delivered: 'completed',
};

/**
 * Records the notification, pushes it down any socket the user has open, and
 * sends it to their phones so it still lands with the app closed. Never
 * throws: a failure here must not stop the email.
 */
async function createInAppNotification(
  bookingId: string | null,
  userId: string,
  title: string,
  body: string,
  type = 'transit_update'
): Promise<void> {
  try {
    const inserted = await pool.query(
      `INSERT INTO public.notifications (user_id, booking_id, title, body, type)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, booking_id, title, body, type, is_read, created_at`,
      [userId, bookingId, title, body, type]
    );

    const notification = inserted.rows[0];
    if (notification) broadcastNotification(userId, notification);
  } catch (err) {
    console.error(`Failed to record in-app notification for booking ${bookingId}:`, err);
  }

  // Separate from the insert: a push is still worth sending if the row failed,
  // and a push failure must not lose the stored notification
  await sendPushToUser(userId, title, body, {
    type,
    ...(bookingId ? { bookingId } : {}),
  });
}

/**
 * Notifies the booking's client about a status change, in the app and by email. Safe to call after every
 * status update: it only sends once per status, and never throws, so callers
 * can fire and forget without affecting the HTTP response.
 */
export async function notifyBookingStatus(bookingId: string, rawStatus: string): Promise<void> {
  const status = STATUS_ALIASES[rawStatus] ?? rawStatus;
  const message = STATUS_MESSAGES[status];
  if (!message) return;

  try {
    // Claim the notification atomically so concurrent or repeated updates send
    // once. The join is a LEFT join on purpose: a job dispatch entered for a
    // walk-in has no user row, and an inner join dropped those clients
    // silently — they never heard anything about their own vehicle.
    const claimed = await pool.query(
      `UPDATE public.bookings b
          SET last_notified_status = $2
        WHERE b.id = $1
          AND b.last_notified_status IS DISTINCT FROM $2
      RETURNING b.user_id, b.booking_reference, b.vehicle_year, b.vehicle_make,
                b.vehicle_model, b.pickup_address, b.dropoff_address, b.driver_id,
                b.contact_email, b.contact_name`,
      [bookingId, status]
    );

    const row = claimed.rows[0];
    if (!row) return;

    // A registered client's details live on their user row; a walk-in dispatch
    // entered by hand has only what was typed onto the booking
    const client = await clientContact(row);

    // Only a client with an account has somewhere in-app to see this
    if (row.user_id) {
      await createInAppNotification(bookingId, row.user_id, message.heading, message.body);
    }

    if (!client.email) return;

    // Who is handling the vehicle matters most in the run-up to collection
    const wantsDriver = status === 'assigned' || status === 'confirmed' || status === 'pickedUp';
    const driver = wantsDriver ? await driverContact(row.driver_id) : {};

    const vehicle = [row.vehicle_year, row.vehicle_make, row.vehicle_model].filter(Boolean).join(' ');
    await sendBookingStatusEmail({
      toEmail: client.email,
      firstName: client.firstName,
      subject: `${message.subject} (${row.booking_reference || 'your booking'})`,
      heading: message.heading,
      body: message.body,
      reference: row.booking_reference,
      vehicle,
      // Before pickup the client needs the collection address; after it, only
      // where the vehicle is going
      pickupAddress: status === 'assigned' || status === 'confirmed' ? row.pickup_address : undefined,
      dropoffAddress: row.dropoff_address,
      driverName: driver.name,
      // Dispatch handles trip calls; the driver's own line is never shared.
      dispatchPhone: driver.name ? SUPPORT_PHONE : undefined,
    });
  } catch (err) {
    console.error(`Failed to send status email for booking ${bookingId}:`, err);
  }
}

/**
 * Confirms a booking once Paystack has been verified. This, not the booking
 * row being written, is the point the job is really on: the app creates the
 * booking before sending the client to checkout, and an abandoned checkout is
 * cancelled again, so emailing any earlier would promise a job that may never
 * happen. Call it only when payment_status actually moved to 'paid'; it never
 * throws.
 */
export async function notifyPaymentReceived(bookingId: string): Promise<void> {
  try {
    const res = await pool.query(
      `SELECT user_id, booking_reference, vehicle_year, vehicle_make, vehicle_model,
              pickup_address, dropoff_address, total_amount, pickup_datetime,
              contact_email, contact_name
         FROM public.bookings
        WHERE id = $1`,
      [bookingId]
    );
    const row = res.rows[0];
    if (!row) return;

    const client = await clientContact(row);
    const heading = 'Booking confirmed';
    const body = 'We have received your payment and your booking is confirmed. We will let you know as soon as a driver is assigned.';

    if (row.user_id) {
      await createInAppNotification(bookingId, row.user_id, heading, body, 'payment');
    }

    if (!client.email) return;

    const vehicle = [row.vehicle_year, row.vehicle_make, row.vehicle_model].filter(Boolean).join(' ');
    await sendBookingStatusEmail({
      toEmail: client.email,
      firstName: client.firstName,
      subject: `Booking confirmed (${row.booking_reference || 'your booking'})`,
      heading,
      body,
      reference: row.booking_reference,
      vehicle,
      pickupAddress: row.pickup_address,
      dropoffAddress: row.dropoff_address,
      amount: naira(row.total_amount),
      note: `Keep this email as your receipt. You can view the booking any time in the ${BRAND.name} app.`,
    });
  } catch (err) {
    console.error(`Failed to send payment confirmation for booking ${bookingId}:`, err);
  }
}

/**
 * Sends the client their copy of an order dispatch raised by hand, and marks
 * the booking as already notified for that status so the generic status email
 * doesn't arrive seconds later saying the same thing in less detail.
 *
 * Used instead of notifyBookingStatus at creation: a walk-in or phoned-in
 * client has agreed terms on the phone and needs the whole order in writing,
 * not a one-line "booking received".
 */
export async function notifyOrderCreated(bookingId: string): Promise<void> {
  try {
    const res = await pool.query(
      `SELECT b.*, d.first_name AS driver_first_name, d.last_name AS driver_last_name,
              u.first_name AS client_first_name, u.last_name AS client_last_name,
              u.email AS client_email
         FROM public.bookings b
         LEFT JOIN public.users d ON d.id = b.driver_id
         LEFT JOIN public.users u ON u.id = b.user_id
        WHERE b.id = $1`,
      [bookingId]
    );
    const row = res.rows[0];
    if (!row) return;

    // Don't let the status notifier repeat this moment in weaker words
    await pool.query(
      `UPDATE public.bookings SET last_notified_status = $2 WHERE id = $1`,
      [bookingId, row.status]
    );

    const doc = buildOrderDocument(row);

    if (row.user_id) {
      await createInAppNotification(
        bookingId,
        row.user_id,
        'Booking created',
        `Your transport order ${doc.reference} is set up. Total ${doc.total}.`,
        'order_created'
      );
    }

    const toEmail = row.client_email || row.contact_email;
    if (!toEmail) {
      console.warn(`Order ${doc.reference} has no client email; nothing sent.`);
      return;
    }

    await sendOrderConfirmationEmail(toEmail, doc);
  } catch (err) {
    console.error(`Failed to send the order confirmation for booking ${bookingId}:`, err);
  }
}

/**
 * Reaches a driver on every channel: stored in-app, pushed to their phone,
 * and emailed. Drivers used to get in-app only, so a driver with the app
 * closed never learned a job had been given to them or taken away.
 */
async function notifyDriver(
  driverId: string,
  bookingId: string | null,
  title: string,
  body: string,
  type: string,
  email?: { subject: string; heading: string; vehicle?: string; reference?: string; note?: string }
): Promise<void> {
  await createInAppNotification(bookingId, driverId, title, body, type);

  if (!email) return;

  try {
    const res = await pool.query(
      `SELECT email, first_name FROM public.users WHERE id = $1`,
      [driverId]
    );
    const driver = res.rows[0];
    if (!driver?.email) return;

    await sendBookingStatusEmail({
      toEmail: driver.email,
      firstName: driver.first_name,
      subject: email.subject,
      heading: email.heading,
      body,
      reference: email.reference,
      vehicle: email.vehicle,
      note: email.note ?? 'Open the driver app to see the job in full.',
    });
  } catch (err) {
    console.error(`Failed to email driver ${driverId}:`, err);
  }
}

/**
 * Notifies a driver in real-time when assigned a new transport job.
 */
export async function notifyDriverAssignment(driverId: string, bookingId: string): Promise<void> {
  try {
    const bookingRes = await pool.query(
      `SELECT id, booking_reference, vehicle_year, vehicle_make, vehicle_model, pickup_address, dropoff_address
       FROM public.bookings
       WHERE id = $1`,
      [bookingId]
    );
    const booking = bookingRes.rows[0];
    if (!booking) return;

    const vehicle = [booking.vehicle_year, booking.vehicle_make, booking.vehicle_model].filter(Boolean).join(' ') || 'Vehicle';
    const ref = booking.booking_reference || booking.id.slice(0, 8);

    await notifyDriver(
      driverId,
      bookingId,
      'New Job Assigned! 🚗',
      `You have been assigned to transport ${vehicle} from ${booking.pickup_address} to ${booking.dropoff_address}.`,
      'driver_assignment',
      {
        subject: `New job assigned (${ref})`,
        heading: 'New job assigned',
        vehicle,
        reference: booking.booking_reference,
      }
    );
  } catch (err) {
    console.error(`Failed to notify driver ${driverId} for booking ${bookingId}:`, err);
  }
}

/**
 * Tells a driver a job has been moved to someone else. Without this they keep
 * a job on their board that is no longer theirs, and may drive to the pickup.
 */
export async function notifyDriverUnassigned(driverId: string, bookingId: string): Promise<void> {
  try {
    const res = await pool.query(
      `SELECT id, booking_reference, vehicle_year, vehicle_make, vehicle_model
         FROM public.bookings WHERE id = $1`,
      [bookingId]
    );
    const booking = res.rows[0];
    if (!booking) return;

    const vehicle =
      [booking.vehicle_year, booking.vehicle_make, booking.vehicle_model].filter(Boolean).join(' ') || 'Vehicle';
    const ref = booking.booking_reference || booking.id.slice(0, 8);

    await notifyDriver(
      driverId,
      bookingId,
      'Job Reassigned',
      `The job to transport ${vehicle} (#${ref}) has been reassigned to another driver. You no longer need to collect it.`,
      'job_reassigned',
      {
        subject: `Job reassigned (${ref})`,
        heading: 'Job reassigned',
        vehicle,
        reference: booking.booking_reference,
        note: 'Please do not travel to the pickup address for this job.',
      }
    );
  } catch (err) {
    console.error(`Failed to tell driver ${driverId} they lost booking ${bookingId}:`, err);
  }
}

/**
 * Tells the client a charge did not go through, so an unpaid booking does not
 * sit silently until it is cancelled.
 */
export async function notifyPaymentFailed(bookingId: string, reason?: string): Promise<void> {
  try {
    const res = await pool.query(
      `SELECT user_id, booking_reference, vehicle_year, vehicle_make, vehicle_model,
              total_amount, contact_email, contact_name
         FROM public.bookings
        WHERE id = $1`,
      [bookingId]
    );
    const row = res.rows[0];
    if (!row) return;

    const client = await clientContact(row);
    const heading = 'Payment did not go through';
    const body = reason
      ? `Your payment was not completed: ${reason}. Your booking is being held, and you can try paying again in the app.`
      : 'Your payment was not completed. Your booking is being held, and you can try paying again in the app.';

    if (row.user_id) {
      await createInAppNotification(bookingId, row.user_id, heading, body, 'payment_failed');
    }

    if (!client.email) return;

    const vehicle = [row.vehicle_year, row.vehicle_make, row.vehicle_model].filter(Boolean).join(' ');
    await sendBookingStatusEmail({
      toEmail: client.email,
      firstName: client.firstName,
      subject: `Payment not completed (${row.booking_reference || 'your booking'})`,
      heading,
      body,
      reference: row.booking_reference,
      vehicle,
      amount: naira(row.total_amount),
      note: 'No money has been taken. Open the app and tap Pay to try again.',
    });
  } catch (err) {
    console.error(`Failed to send payment failure for booking ${bookingId}:`, err);
  }
}

/**
 * Notifies both client and driver if a booking is cancelled.
 */
export async function notifyBookingCancelled(bookingId: string): Promise<void> {
  try {
    const res = await pool.query(
      `SELECT id, user_id, driver_id, booking_reference, vehicle_make, vehicle_model,
              dropoff_address, contact_email, contact_name
         FROM public.bookings
        WHERE id = $1`,
      [bookingId]
    );
    const b = res.rows[0];
    if (!b) return;

    const vehicle = [b.vehicle_make, b.vehicle_model].filter(Boolean).join(' ') || 'Vehicle';
    const ref = b.booking_reference || b.id.slice(0, 8);
    const client = await clientContact(b);

    // Notify client, in the app when they have one and by email either way
    if (b.user_id) {
      await createInAppNotification(
        bookingId,
        b.user_id,
        'Booking Cancelled',
        `Your booking for ${vehicle} (#${ref}) has been cancelled.`,
        'booking_cancelled'
      );
    }

    if (client.email) {
      await sendBookingStatusEmail({
        toEmail: client.email,
        firstName: client.firstName,
        subject: `Booking cancelled (${ref})`,
        heading: 'Booking cancelled',
        body: 'This booking has been cancelled and no driver will be sent.',
        reference: b.booking_reference,
        vehicle,
        dropoffAddress: b.dropoff_address,
        note: 'If you were charged for this booking, any refund follows your payment provider\'s usual timeline. Reply to this email if anything looks wrong.',
      });
    }

    // Notify the driver, who may already be on the way to the vehicle
    if (b.driver_id) {
      await notifyDriver(
        b.driver_id,
        bookingId,
        'Job Cancelled',
        `The transport job for ${vehicle} (#${ref}) has been cancelled.`,
        'job_cancelled',
        { subject: `Job cancelled (${ref})`, heading: 'Job cancelled', vehicle, reference: b.booking_reference }
      );
    }
  } catch (err) {
    console.error(`Failed to notify cancellation for booking ${bookingId}:`, err);
  }
}
