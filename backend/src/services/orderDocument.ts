import { SUPPORT_PHONE } from '../settings';
import { BRAND } from './emailLayout';

/**
 * One description of a booking's order, shared by the email the client
 * receives and the PDF dispatch can download. Both render from this, so the
 * document a client is sent and the one staff hand over always say the same
 * thing.
 */

export interface OrderSection {
  title: string;
  rows: { label: string; value: string }[];
}

export interface OrderDocument {
  reference: string;
  createdAt: Date;
  clientName: string;
  sections: OrderSection[];
  /** The headline figure, already formatted. */
  total: string;
  paid: boolean;
  paymentNote: string;
}

/** Naira, whole numbers — the same format the apps and dashboard use. */
export function naira(value: unknown): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return `NGN ${Math.round(amount).toLocaleString('en-NG')}`;
}

const text = (value: unknown, fallback = '—'): string => {
  const s = value == null ? '' : String(value).trim();
  return s.length > 0 ? s : fallback;
};

const SERVICE_LABELS: Record<string, string> = {
  standard: 'Standard',
  express: 'Express',
  whiteGlove: 'White Glove',
};

function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-NG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Lagos',
  });
}

/** Builds the order document from a bookings row (plus any joined driver). */
export function buildOrderDocument(b: Record<string, any>): OrderDocument {
  const vehicle =
    [b.vehicle_year, b.vehicle_make, b.vehicle_model].filter(Boolean).join(' ') || 'Vehicle';

  const clientName =
    [b.client_first_name, b.client_last_name].filter(Boolean).join(' ').trim() ||
    text(b.contact_name, 'Client');

  const paid = b.payment_status === 'paid';
  const hasInsurance = !!b.has_insurance;
  const insuranceFee = Number(b.insurance_fee ?? b.insurance_amount ?? 0);
  const vehicleValue = Number(b.vehicle_value ?? 0);
  const basePrice = Number(b.base_price ?? 0);

  const sections: OrderSection[] = [
    {
      title: 'Vehicle',
      rows: [
        { label: 'Vehicle', value: vehicle },
        { label: 'Colour', value: text(b.vehicle_color) },
        { label: 'VIN / chassis', value: text(b.vehicle_vin) },
        {
          label: 'Declared value',
          value: vehicleValue > 0 ? naira(vehicleValue) : 'Not stated',
        },
      ],
    },
    {
      title: 'Collection & delivery',
      rows: [
        { label: 'Collecting from', value: text(b.pickup_address) },
        { label: 'Scheduled for', value: formatDate(b.pickup_datetime) },
        { label: 'Delivering to', value: text(b.dropoff_address) },
      ],
    },
    {
      title: 'Service',
      rows: [
        {
          label: 'Service type',
          value: SERVICE_LABELS[b.service_type] || text(b.service_type, 'Standard'),
        },
        {
          label: 'Transport',
          value: String(b.transport_mode || '').includes('enclosed') ? 'Enclosed' : 'Open',
        },
        { label: 'Insurance', value: hasInsurance ? 'Covered' : 'Not taken' },
      ],
    },
  ];

  const charges: { label: string; value: string }[] = [
    { label: 'Transport fee', value: naira(basePrice > 0 ? basePrice : Number(b.total_amount) - insuranceFee) },
  ];
  if (hasInsurance || insuranceFee > 0) {
    charges.push({ label: 'Insurance fee', value: naira(insuranceFee) });
  }
  charges.push({ label: 'Total', value: naira(b.total_amount) });
  sections.push({ title: 'Charges', rows: charges });

  // A driver is often not on the job yet when dispatch raises the order
  if (b.driver_first_name || b.driver_last_name) {
    sections.push({
      title: 'Driver',
      rows: [
        {
          label: 'Driver',
          value: [b.driver_first_name, b.driver_last_name].filter(Boolean).join(' ') || 'Assigned',
        },
        // Dispatch's line, never the driver's own - a client ringing the
        // driver mid-journey takes their attention off the road.
        { label: 'Contact us about this trip', value: SUPPORT_PHONE },
      ],
    });
  }

  return {
    reference: text(b.booking_reference, String(b.id || '').slice(0, 8).toUpperCase()),
    createdAt: b.created_at ? new Date(b.created_at) : new Date(),
    clientName,
    sections,
    total: naira(b.total_amount),
    paid,
    paymentNote: paid
      ? `Paid in full${b.payment_channel ? ` by ${b.payment_channel}` : ''}.`
      : `Payment outstanding. Our team will confirm how to settle this before collection.`,
  };
}

/** The columns both the email and the PDF need. Keep the two in step. */
export const ORDER_DOCUMENT_COLUMNS = `
  b.id, b.booking_reference, b.created_at, b.contact_name, b.contact_email,
  b.vehicle_year, b.vehicle_make, b.vehicle_model, b.vehicle_color, b.vehicle_vin,
  b.vehicle_value, b.pickup_address, b.pickup_datetime, b.dropoff_address,
  b.service_type, b.transport_mode, b.has_insurance, b.insurance_fee,
  b.insurance_amount, b.base_price, b.total_amount, b.payment_status,
  b.payment_channel, b.user_id
`;

export const BRAND_NAME = BRAND.name;
