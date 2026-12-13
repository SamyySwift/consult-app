import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Receipt, Truck } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { ExpenseDialog } from '../components/ExpenseDialog';
import { createFleetVehicle, fetchExpenseCategories, fetchFleet, updateFleetVehicle } from '../lib/api';
import { FLEET_KINDS, FLEET_STATUSES, fleetKindLabel, fleetStatusOf, formatDay } from '../lib/expenses';
import { formatNaira } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  EmptyState,
  Field,
  IconTile,
  Input,
  Loading,
  Pagination,
  SearchField,
  Select,
  StatsStrip,
  SurfaceCard,
  Textarea,
  Toolbar,
  usePagination,
} from '../components/ui';

/** The company's own trucks and car carriers, and what each has cost to run. */
export function FleetView() {
  const [fleet, setFleet] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null, {} for new, or a vehicle
  const [expenseFor, setExpenseFor] = useState(null); // vehicle to record an expense against
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [vehicles, cats] = await Promise.all([fetchFleet(), fetchExpenseCategories()]);
      setFleet(vehicles);
      setCategories(cats);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fleet;
    return fleet.filter((f) =>
      [f.name, f.plate_number, f.make_model, f.driver_name, fleetKindLabel(f.kind)].some(
        (v) => v && v.toLowerCase().includes(q),
      ),
    );
  }, [fleet, search]);
  const pager = usePagination(filtered, { pageSize: 12, resetKey: search });

  const inService = fleet.filter((f) => f.status !== 'retired');
  const carriers = inService.filter((f) => f.kind === 'carrier');
  const capacity = carriers.reduce((s, f) => s + (f.capacity || 0), 0);
  const inWorkshop = fleet.filter((f) => f.status === 'maintenance').length;
  const spentThisMonth = fleet.reduce((s, f) => s + (f.spent_this_month || 0), 0);

  const flash = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 3500);
  };

  if (loading) return <Loading label="Loading the fleet…" />;

  return (
    <div className="flex flex-col gap-5 px-4 md:px-8 pb-10">
      <Toolbar summary="Company trucks and car carriers. Record fuel and repairs against them to see what each costs to run.">
        <SearchField value={search} onChange={setSearch} placeholder="Search name, plate, driver…" className="md:w-72" />
        <Button icon={Plus} onClick={() => setEditing({})}>
          Add vehicle
        </Button>
      </Toolbar>

      {loadError && (
        <Alert
          tone="error"
          action={
            <Button variant="ghost" size="sm" onClick={load}>
              Retry
            </Button>
          }
        >
          Couldn't load the fleet: {loadError}
        </Alert>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}

      <StatsStrip
        items={[
          { label: 'Vehicles in service', value: inService.length },
          { label: 'Car carriers', value: carriers.length, tone: 'text-accent' },
          { label: 'Carrier capacity', value: `${capacity} cars` },
          { label: 'In the workshop', value: inWorkshop },
          { label: 'Spent this month', value: formatNaira(spentThisMonth) },
        ]}
      />

      {fleet.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No vehicles yet"
          subtitle="Add your carriers and trucks so fuel and repairs can be recorded against them."
          className="max-w-md mx-auto mt-4"
        />
      ) : (
        <>
          <div
            ref={pager.listRef}
            className="grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-3 scroll-mt-4"
          >
            {pager.pageItems.map((vehicle) => (
              <VehicleCard
                key={vehicle.id}
                vehicle={vehicle}
                onEdit={() => setEditing(vehicle)}
                onRecordExpense={() => setExpenseFor(vehicle)}
              />
            ))}
          </div>
          {filtered.length === 0 && (
            <p className="text-center text-[14px] text-white/55 py-10">No vehicles match your search.</p>
          )}
          <Pagination {...pager} onChange={pager.setPage} noun="vehicles" />
        </>
      )}

      {editing && (
        <FleetVehicleDialog
          vehicle={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={(saved, isNew) => {
            setEditing(null);
            setFleet((list) => (isNew ? [...list, saved] : list.map((f) => (f.id === saved.id ? saved : f))));
            flash(isNew ? `${saved.name} added to the fleet.` : `${saved.name} updated.`);
          }}
        />
      )}
      {expenseFor && (
        <ExpenseDialog
          preset={{
            kind: 'company',
            fleet_vehicle_id: expenseFor.id,
            driver_id: expenseFor.driver_id ?? '',
          }}
          categories={categories}
          fleet={fleet}
          onClose={() => setExpenseFor(null)}
          onSaved={(saved) => {
            setExpenseFor(null);
            flash(`Recorded ${formatNaira(saved.amount)} against ${expenseFor.name}.`);
            load();
          }}
          onDeleted={() => setExpenseFor(null)}
        />
      )}
    </div>
  );
}

function VehicleCard({ vehicle, onEdit, onRecordExpense }) {
  const status = fleetStatusOf(vehicle.status);
  return (
    <SurfaceCard radius="rounded-[26px]" className={`p-5 flex flex-col gap-4 ${vehicle.status === 'retired' ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3.5">
        <IconTile icon={Truck} accent={vehicle.status === 'active'} />
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-bold text-white truncate">{vehicle.name}</div>
          <div className="text-[12px] text-white/50 truncate">
            {[fleetKindLabel(vehicle.kind), vehicle.make_model].filter(Boolean).join(' · ')}
          </div>
        </div>
        <Badge compact tone={status.tone}>
          {status.label}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
        <Fact label="Plate number" value={vehicle.plate_number || '—'} mono />
        <Fact
          label="Capacity"
          value={vehicle.capacity != null ? `${vehicle.capacity} car${vehicle.capacity === 1 ? '' : 's'}` : '—'}
        />
        <Fact label="Usual driver" value={vehicle.driver_name || 'Not assigned'} muted={!vehicle.driver_name} />
        <Fact label="Last expense" value={vehicle.last_expense_on ? formatDay(vehicle.last_expense_on) : 'None yet'} muted={!vehicle.last_expense_on} />
      </dl>

      <div className="flex items-end justify-between gap-3 rounded-[18px] bg-surface-variant/60 border border-white/6 px-4 py-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[1.2px] text-white/45">This month</div>
          <div className="text-[18px] font-extrabold text-white tabular-nums">{formatNaira(vehicle.spent_this_month)}</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-white/45">All time</div>
          <div className="text-[13px] font-semibold text-white/80 tabular-nums">{formatNaira(vehicle.total_spent)}</div>
        </div>
      </div>

      <div className="flex gap-2 [&>*]:flex-1">
        <Button variant="outline" size="sm" icon={Pencil} onClick={onEdit}>
          Edit
        </Button>
        <Button variant="glass" size="sm" icon={Receipt} onClick={onRecordExpense} disabled={vehicle.status === 'retired'}>
          Record expense
        </Button>
      </div>
    </SurfaceCard>
  );
}

function Fact({ label, value, mono = false, muted = false }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-white/45">{label}</dt>
      <dd className={`truncate font-semibold ${muted ? 'text-white/40' : 'text-white/90'} ${mono ? 'tabular-nums tracking-[0.5px]' : ''}`}>
        {value}
      </dd>
    </div>
  );
}

function FleetVehicleDialog({ vehicle, onClose, onSaved }) {
  const { drivers } = useAppContext();
  const [form, setForm] = useState({
    name: vehicle?.name ?? '',
    plate_number: vehicle?.plate_number ?? '',
    kind: vehicle?.kind ?? 'carrier',
    make_model: vehicle?.make_model ?? '',
    capacity: vehicle?.capacity ?? '',
    driver_id: vehicle?.driver_id ?? '',
    status: vehicle?.status ?? 'active',
    notes: vehicle?.notes ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Give the vehicle a name, e.g. “Carrier 1”.');
    setError('');
    setSaving(true);
    const body = { ...form, capacity: form.capacity === '' ? null : Number(form.capacity), driver_id: form.driver_id || null };
    try {
      const saved = vehicle ? await updateFleetVehicle(vehicle.id, body) : await createFleetVehicle(body);
      onSaved(saved, !vehicle);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      as="form"
      onSubmit={submit}
      eyebrow="Fleet"
      title={vehicle ? `Edit ${vehicle.name}` : 'Add a vehicle'}
      onClose={onClose}
      footer={
        <>
          <Button variant="glass" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>{vehicle ? 'Save changes' : 'Add vehicle'}</Button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Name *">
          <Input value={form.name} onChange={set('name')} placeholder="e.g. Carrier 1" autoFocus />
        </Field>
        <Field label="Plate number">
          <Input value={form.plate_number} onChange={set('plate_number')} placeholder="e.g. LSD-123-XY" />
        </Field>
        <Field label="Type">
          <Select value={form.kind} onChange={set('kind')}>
            {FLEET_KINDS.map((k) => (
              <option key={k.value} value={k.value}>{k.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Cars it carries" hint={form.kind === 'carrier' ? 'How many cars fit on the carrier' : undefined}>
          <Input
            value={form.capacity}
            onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value.replace(/\D/g, '').slice(0, 3) }))}
            inputMode="numeric"
            placeholder="e.g. 7"
          />
        </Field>
        <Field label="Make & model">
          <Input value={form.make_model} onChange={set('make_model')} placeholder="e.g. MAN TGS 26.440" />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={set('status')}>
            {FLEET_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Usual driver">
        <Select value={form.driver_id} onChange={set('driver_id')}>
          <option value="">Not assigned</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>{d.full_name || 'Driver'}</option>
          ))}
        </Select>
      </Field>
      <Field label="Notes">
        <Textarea rows={2} value={form.notes} onChange={set('notes')} placeholder="Insurance renewal, service schedule…" />
      </Field>
    </Dialog>
  );
}
