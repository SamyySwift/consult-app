import { Resend } from 'resend';
import dotenv from 'dotenv';
import { BRAND, EmailRow, renderBrandEmail } from './emailLayout';
import { OrderDocument } from './orderDocument';

dotenv.config();

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const fromEmail = process.env.SENDER_EMAIL || 'onboarding@resend.dev';
const from = `${BRAND.name} <${fromEmail}>`;

/** Sends one rendered email, logging rather than throwing on failure. */
async function deliver(to: string, subject: string, html: string, kind: string): Promise<boolean> {
  console.log(`📨 [${kind}] ${to} | ${subject}`);

  if (!resend) {
    console.warn(`⚠️ RESEND_API_KEY not configured. ${kind} email to ${to} not sent.`);
    return false;
  }

  try {
    const { data, error } = await resend.emails.send({ from, to: [to], subject, html });

    if (error) {
      console.error(`❌ Resend API error sending ${kind} to ${to}:`, error);
      return false;
    }

    console.log(`✅ ${kind} email sent via Resend:`, data?.id);
    return true;
  } catch (err) {
    console.error(`❌ Failed to send ${kind} email to ${to}:`, err);
    return false;
  }
}

export async function sendOtpEmail(toEmail: string, otpCode: string): Promise<boolean> {
  // Printed so a developer can still sign in with Resend unconfigured
  console.log(`📨 [OTP Dispatch] Target: ${toEmail} | Code: ${otpCode}`);

  if (!resend) {
    console.warn('⚠️ RESEND_API_KEY not configured. OTP printed above for testing.');
    return true;
  }

  return deliver(
    toEmail,
    `${otpCode} is your ${BRAND.name} verification code`,
    renderBrandEmail({
      preheader: `Your verification code is ${otpCode}. It expires in 10 minutes.`,
      heading: 'Verify your email',
      intro: `Welcome to ${BRAND.name}. Enter this code in the app to finish setting up your account.`,
      highlight: { value: otpCode, caption: 'Valid for 10 minutes', letterSpacing: '8px' },
      note: 'If you did not request this code, you can safely ignore this email.',
    }),
    'OTP'
  );
}

/**
 * A dashboard sign-up or sign-in code. Unlike the app's code, it stays out of
 * the subject line and the logs, since the logs are readable by anyone with
 * access to the Railway project and the code opens the admin dashboard.
 */
export async function sendAdminOtpEmail(
  toEmail: string,
  otpCode: string,
  purpose: 'signup' | 'login'
): Promise<boolean> {
  if (!resend) {
    if (process.env.NODE_ENV === 'production') {
      console.error('❌ RESEND_API_KEY not configured. Admin code not sent.');
      return false;
    }
    console.log(`📨 [Admin OTP, dev only] ${toEmail} | Code: ${otpCode}`);
    return true;
  }

  const signup = purpose === 'signup';
  return deliver(
    toEmail,
    signup ? `Confirm your ${BRAND.name} admin account` : `Your ${BRAND.name} admin sign-in code`,
    renderBrandEmail({
      preheader: `Your code is ${otpCode}. It expires in 10 minutes.`,
      heading: signup ? 'Confirm your admin account' : 'Sign in to the dashboard',
      intro: signup
        ? `Enter this code on the dashboard to finish creating your ${BRAND.name} admin account.`
        : `Enter this code on the dashboard to finish signing in to ${BRAND.name}.`,
      highlight: { value: otpCode, caption: 'Valid for 10 minutes', letterSpacing: '8px' },
      note: signup
        ? 'If you did not try to create an admin account, ignore this email.'
        : 'If you did not just try to sign in, someone has your password. Change it, and ignore this code.',
    }),
    signup ? 'Admin sign-up code' : 'Admin sign-in code'
  );
}

/** Sent once, after the email address is verified. */
export async function sendWelcomeEmail(toEmail: string, firstName?: string): Promise<boolean> {
  return deliver(
    toEmail,
    `Welcome to ${BRAND.name}`,
    renderBrandEmail({
      preheader: `Your ${BRAND.name} account is ready.`,
      heading: `Welcome aboard${firstName ? `, ${firstName}` : ''}`,
      intro: `Your ${BRAND.name} account is verified and ready. Book a vehicle transport in the app and we will keep you posted at every step — assigned, collected, in transit and delivered.`,
      note: 'We will only email you about your bookings and your account.',
    }),
    'Welcome'
  );
}

/**
 * The client's copy of an order raised by dispatch. Built from the same
 * [OrderDocument] as the downloadable PDF, so the email and the file staff
 * send over never disagree.
 */
export async function sendOrderConfirmationEmail(
  toEmail: string,
  doc: OrderDocument
): Promise<boolean> {
  // Section headings become their own labelled row, which keeps the single
  // table the layout offers readable without inventing a second component
  const rows: EmailRow[] = [{ label: 'Booking', value: doc.reference }];
  for (const section of doc.sections) {
    for (const row of section.rows) rows.push(row);
  }

  const firstName = doc.clientName.trim().split(/\s+/)[0];

  return deliver(
    toEmail,
    `Your booking with ${BRAND.name} (${doc.reference})`,
    renderBrandEmail({
      preheader: `Your vehicle transport order ${doc.reference} — ${doc.total}.`,
      heading: 'Your transport order',
      intro: `Hi ${firstName || 'there'}, we have set up your vehicle transport. Here is everything on the order — please check it over and tell us straight away if anything is wrong.`,
      rows,
      highlight: { value: doc.total, caption: doc.paid ? 'Paid in full' : 'Total payable' },
      note: doc.paymentNote,
    }),
    'Order'
  );
}

export interface BookingStatusEmail {
  toEmail: string;
  firstName?: string;
  subject: string;
  heading: string;
  body: string;
  reference?: string;
  vehicle?: string;
  pickupAddress?: string;
  dropoffAddress?: string;
  driverName?: string;
  /**
   * Dispatch's number, not the driver's. Clients are never given a driver's
   * own line: they ring it mid-journey and distract the driver.
   */
  dispatchPhone?: string;
  amount?: string;
  /** Replaces the default "track it in the app" closing line. */
  note?: string;
}

export async function sendBookingStatusEmail(email: BookingStatusEmail): Promise<boolean> {
  const rows: EmailRow[] = [
    email.reference ? { label: 'Booking', value: email.reference } : null,
    email.vehicle ? { label: 'Vehicle', value: email.vehicle } : null,
    email.pickupAddress ? { label: 'Collecting from', value: email.pickupAddress } : null,
    email.dropoffAddress ? { label: 'Delivering to', value: email.dropoffAddress } : null,
    email.driverName ? { label: 'Driver', value: email.driverName } : null,
    email.dispatchPhone
      ? { label: 'Contact us about this trip', value: email.dispatchPhone }
      : null,
    email.amount ? { label: 'Amount', value: email.amount } : null,
  ].filter((row): row is EmailRow => row !== null);

  return deliver(
    email.toEmail,
    email.subject,
    renderBrandEmail({
      preheader: email.body,
      heading: email.heading,
      intro: `Hi ${email.firstName?.trim() || 'there'}, ${email.body}`,
      rows,
      note: email.note ?? `Open the ${BRAND.name} app and tap Track to follow your vehicle on the map.`,
    }),
    'Status'
  );
}
