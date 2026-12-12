import React, { useMemo, useState } from 'react';
import { ExternalLink, Paperclip, Trash2, X } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { createExpense, deleteExpense, updateExpense, uploadDocument } from '../lib/api';
import { EXPENSE_KINDS, PAYMENT_METHODS, categoriesFor, today } from '../lib/expenses';
import { shortRef, vehicleName } from '../lib/format';
import { statusOf } from '../lib/status';
import { Alert, Button, Dialog, Field, Input, SegmentedControl, Select, Textarea } from './ui';

const money = (value) => {
  const digits = String(value ?? '').replace(/[^\d.]/g, '');
  const n = parseFloat(digits);
  return Number.isFinite(n) ? n : 0;
};
const moneyText = (value) => {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits ? Number(digits).toLocaleString('en-US') : '';
};

/**
 * Record or edit an expense. `preset` fills a new one, e.g. { kind: 'trip',
 * booking_id } from a job's drawer. Categories and the fleet come from the
 * caller, which already holds them.
 */
export function ExpenseDialog({ expense, preset = {}, categories, fleet, onClose, onSaved, onDeleted }) {
  const { jobs, drivers } = useAppContext();
  const editing = Boolean(expense?.id);
  const start = expense ?? preset;

  const [kind, setKind] = useState(start.kind ?? 'trip');
  const [bookingId, setBookingId] = useState(start.booking_id ?? '');
  const [driverId, setDriverId] = useState(start.driver_id ?? '');
  const [fleetId, setFleetId] = useState(start.fleet_vehicle_id ?? '');
  const [categoryId, setCategoryId] = useState(start.category_id ?? '');
  const [amount, setAmount] = useState(start.amount ? moneyText(Math.round(start.amount)) : '');
  const [spentOn, setSpentOn] = useState(start.spent_on ?? today());
  const [method, setMethod] = useState(start.payment_method ?? 'cash');
  const [paidTo, setPaidTo] = useState(start.paid_to ?? '');
  const [description, setDescription] = useState(start.description ?? '');
  const [receipt, setReceipt] = useState(start.receipt_url ?? '');

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  // Jobs that are running or recent come first; cancelled ones last
  const jobOptions = useMemo(
    () =>
      [...jobs].sort(
        (a, b) =>
          Number(a.status === 'cancelled') - Number(b.status === 'cancelled') ||
          new Date(b.createdAtRaw) - new Date(a.createdAtRaw),
      ),
    [jobs],
  );
  const job = jobs.find((j) => j.id === bookingId);
  const categoryOptions = categoriesFor(categories, kind, categoryId);
  const fleetOptions = fleet.filter((f) => f.status !== 'retired' || f.id === fleetId);

  const pickJob = (id) => {
    setBookingId(id);
    // A trip's money normally goes to the job's driver
    const picked = jobs.find((j) => j.id === id);
    if (kind === 'trip' && picked?.driverId) setDriverId(picked.driverId);
  };

  const switchKind = (next) => {
    setKind(next);
    // Keep the category only if the other kind offers it too
    if (categoryId && !categoriesFor(categories, next).some((c) => c.id === categoryId)) setCategoryId('');
  };

  const attachReceipt = async (file) => {
    setError('');
    if (file.size > 8 * 1024 * 1024) {
      setError(`${file.name} is larger than 8 MB.`);
      return;
    }
    setUploading(true);
    try {
      const dataUri = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
        reader.readAsDataURL(file);
      });
      setReceipt(await uploadDocument(dataUri, file.name, 'receipts'));
    } catch (err) {
      setError(err.message || 'Could not attach the receipt.');
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    setError('');
    if (kind === 'trip' && !bookingId) return setError('Pick the job this trip expense was for.');
    if (money(amount) <= 0) return setError('Enter how much was spent.');
    if (!spentOn) return setError('Enter the date the money was spent.');
    if (!categoryId) return setError('Choose a category.');

    const body = {
      kind,
      amount: money(amount),
      spent_on: spentOn,
      category_id: categoryId,
      booking_id: bookingId || null,
      driver_id: driverId || null,
      fleet_vehicle_id: fleetId || null,
      payment_method: method,
      paid_to: paidTo,
      description,
      receipt_url: receipt || null,
    };
    setSaving(true);
    try {
      const saved = editing ? await updateExpense(expense.id, body) : await createExpense(body);
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    try {
      await deleteExpense(expense.id);
      onDeleted(expense.id);
    } catch (err) {
      setError(err.message);
      setSaving(false);
      setConfirmDelete(false);
    }
  };

  return (
    <Dialog
      eyebrow={editing ? 'Edit expense' : 'Record expense'}
      title={kind === 'trip' ? 'Trip expense' : 'Company expense'}
      onClose={onClose}
      width="max-w-[620px]"
      footer={
        <>
          {editing &&
            (confirmDelete ? (
              <Button variant="danger" icon={Trash2} onClick={remove} loading={saving} className="md:mr-auto">
                Yes, delete it
              </Button>
            ) : (
              <Button variant="dangerGhost" icon={Trash2} onClick={() => setConfirmDelete(true)} className="md:mr-auto">
                Delete
              </Button>
            ))}
          <Button variant="glass" onClick={confirmDelete ? () => setConfirmDelete(false) : onClose}>
            Cancel
          </Button>
          {!confirmDelete && (
            <Button onClick={submit} loading={saving} disabled={uploading}>
              {editing ? 'Save changes' : 'Record expense'}
            </Button>
          )}
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}

      <SegmentedControl
        className="self-start"
        value={kind}
        onChange={switchKind}
        options={EXPENSE_KINDS.map((k) => ({ value: k.value, label: `${k.label} expense` }))}
      />
      <p className="-mt-2 text-[12px] text-white/50">
        {kind === 'trip'
          ? 'Money for a particular job: feeding, accommodation, tolls on the way.'
          : 'Money the business spent: fuel, repairs, parts, salaries, office costs.'}
      </p>

      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Amount">
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-white/45 pointer-events-none">
              ₦
            </span>
            <Input
              value={amount}
              onChange={(e) => setAmount(moneyText(e.target.value))}
              inputMode="numeric"
              placeholder="0"
              className="pl-9 tabular-nums"
              autoFocus={!editing}
            />
          </div>
        </Field>
        <Field label="Date spent">
          <Input type="date" value={spentOn} max={today()} onChange={(e) => setSpentOn(e.target.value)} />
        </Field>
      </div>

      <Field label="Category">
        <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Choose a category…</option>
          {categoryOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.is_active ? '' : ' (switched off)'}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label={kind === 'trip' ? 'Job' : 'Job (optional)'}
        hint={job ? `${job.pickup?.address} → ${job.dropoff?.address}` : undefined}
      >
        <Select value={bookingId} onChange={(e) => pickJob(e.target.value)}>
          <option value="">{kind === 'trip' ? 'Pick the job…' : 'Not for a particular job'}</option>
          {jobOptions.map((j) => (
            <option key={j.id} value={j.id}>
              #{shortRef(j.id)} · {vehicleName(j)} · {j.driverId ? j.driverName : 'no driver'}
              {j.status === 'cancelled' || j.status === 'completed' ? ` · ${statusOf(j.status).label}` : ''}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid sm:grid-cols-2 gap-4">
        <Field label={kind === 'trip' ? 'Driver' : 'Driver (optional)'}>
          <Select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
            <option value="">No driver</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name || 'Driver'}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Fleet vehicle (optional)">
          <Select value={fleetId} onChange={(e) => setFleetId(e.target.value)}>
            <option value="">{fleet.length ? 'No vehicle' : 'No fleet vehicles yet'}</option>
            {fleetOptions.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
                {f.plate_number ? ` · ${f.plate_number}` : ''}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Paid with">
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Paid to (optional)">
          <Input
            value={paidTo}
            onChange={(e) => setPaidTo(e.target.value)}
            placeholder={kind === 'trip' ? 'e.g. the driver' : 'e.g. filling station, mechanic'}
          />
        </Field>
      </div>

      <Field label="Note (optional)">
        <Textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What it was for"
        />
      </Field>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium text-white">Receipt (optional)</span>
        {receipt ? (
          <div className="flex items-center gap-2">
            <a
              href={receipt}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface-variant text-[12px] font-semibold text-white/85 hover:text-white"
            >
              <ExternalLink size={14} /> View receipt
            </a>
            <button
              type="button"
              onClick={() => setReceipt('')}
              aria-label="Remove receipt"
              className="grid place-items-center size-9 rounded-full text-white/50 cursor-pointer hover:bg-white/8 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <label
            className={`flex items-center justify-center gap-2 h-11 rounded-full border border-dashed border-line text-[13px] font-semibold text-white/70 transition-colors ${
              uploading ? 'opacity-60' : 'cursor-pointer hover:border-white/30 hover:text-white'
            }`}
          >
            <Paperclip size={15} strokeWidth={2.2} />
            {uploading ? 'Uploading…' : 'Attach a photo or PDF'}
            <input
              type="file"
              accept="image/*,application/pdf"
              disabled={uploading}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) attachReceipt(file);
              }}
            />
          </label>
        )}
      </div>
    </Dialog>
  );
}
