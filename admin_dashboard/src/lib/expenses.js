// Shared pieces for the Expenses, Fleet, Earnings and job-drawer screens

import { shortRef } from './format';

export const EXPENSE_KINDS = [
  { value: 'trip', label: 'Trip' },
  { value: 'company', label: 'Company' },
];

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'card', label: 'Card / POS' },
  { value: 'other', label: 'Other' },
];
export const paymentMethodLabel = (value) =>
  PAYMENT_METHODS.find((m) => m.value === value)?.label ?? 'Other';

export const CATEGORY_SCOPES = [
  { value: 'trip', label: 'Trips' },
  { value: 'company', label: 'Company' },
  { value: 'both', label: 'Both' },
];

export const FLEET_KINDS = [
  { value: 'carrier', label: 'Car carrier' },
  { value: 'truck', label: 'Truck' },
  { value: 'van', label: 'Van' },
  { value: 'car', label: 'Car' },
  { value: 'other', label: 'Other' },
];
export const fleetKindLabel = (value) => FLEET_KINDS.find((k) => k.value === value)?.label ?? 'Vehicle';

export const FLEET_STATUSES = [
  { value: 'active', label: 'In service', tone: 'success' },
  { value: 'maintenance', label: 'In the workshop', tone: 'warning' },
  { value: 'retired', label: 'Retired', tone: 'neutral' },
];
export const fleetStatusOf = (value) => FLEET_STATUSES.find((s) => s.value === value) ?? FLEET_STATUSES[0];

/** Categories offered for a kind of expense: active ones in scope, plus `keepId` (the one already chosen). */
export const categoriesFor = (categories, kind, keepId) =>
  categories.filter(
    (c) => c.id === keepId || (c.is_active && (c.applies_to === 'both' || c.applies_to === kind)),
  );

const pad = (n) => String(n).padStart(2, '0');
/** A Date as YYYY-MM-DD in local time (toISOString would shift it to UTC). */
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDay(new Date());

/** "12 Dec 2026" from YYYY-MM-DD, without the UTC shift `new Date('2026-12-12')` gives. */
export function formatDay(day, { year = true } = {}) {
  if (!day) return '—';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
  });
}

export const PERIODS = [
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'quarter', label: 'Last 3 months' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
];

/** { from, to } (YYYY-MM-DD, either may be empty) for a period value. */
export function periodRange(period) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (period) {
    case 'month':
      return { from: isoDay(new Date(y, m, 1)), to: isoDay(now) };
    case 'lastMonth':
      return { from: isoDay(new Date(y, m - 1, 1)), to: isoDay(new Date(y, m, 0)) };
    case 'quarter':
      return { from: isoDay(new Date(y, m - 2, 1)), to: isoDay(now) };
    case 'year':
      return { from: isoDay(new Date(y, 0, 1)), to: isoDay(now) };
    default:
      return { from: '', to: '' };
  }
}

/** What an expense was spent on, in a few words: the job or the fleet vehicle. */
export function expenseLink(e) {
  if (e.booking_id) {
    const vehicle = [e.vehicle_year, e.vehicle_make, e.vehicle_model].filter(Boolean).join(' ');
    return { label: `#${shortRef(e.booking_id)}`, detail: vehicle || 'Job' };
  }
  if (e.fleet_vehicle_id) {
    return { label: e.fleet_vehicle_name || 'Fleet vehicle', detail: e.fleet_plate_number || 'Fleet' };
  }
  return null;
}

/** The expenses as a CSV file download. */
export function downloadExpensesCsv(expenses, fileName) {
  const header = [
    'Date', 'Type', 'Category', 'Amount (NGN)', 'Description', 'Paid to', 'Method',
    'Job', 'Route', 'Driver', 'Fleet vehicle', 'Plate', 'Receipt', 'Recorded by',
  ];
  const rows = expenses.map((e) => [
    e.spent_on,
    e.kind === 'trip' ? 'Trip' : 'Company',
    e.category_name || 'Uncategorised',
    Number(e.amount).toFixed(2),
    e.description,
    e.paid_to,
    paymentMethodLabel(e.payment_method),
    e.booking_id ? shortRef(e.booking_id) : '',
    e.booking_id ? `${e.pickup_address || ''} → ${e.dropoff_address || ''}` : '',
    e.driver_name || '',
    e.fleet_vehicle_name || '',
    e.fleet_plate_number || '',
    e.receipt_url || '',
    e.recorded_by_name || '',
  ]);
  // Quote every cell; a leading =, +, - or @ would run as a formula in Excel
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
