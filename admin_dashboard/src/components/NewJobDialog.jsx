import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Car,
  CircleCheck,
  FileText,
  MapPin,
  Paperclip,
  Search,
  ShieldCheck,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import {
  createAdminBooking,
  fetchAdminClients,
  fetchInsuranceSettings,
  fetchPricing,
  resolveAddress,
  searchAddresses,
  uploadDocument,
} from '../lib/api';
import { driverWorkloads } from '../lib/drivers';
import { formatNaira } from '../lib/format';
import { DriverPicker } from './DriverPicker';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Dialog,
  Eyebrow,
  Field,
  Input,
  SearchField,
  SegmentedControl,
  Select,
  SurfaceCard,
} from './ui';

const VEHICLE_TYPES = [
  { value: 'sedan', label: 'Sedan / Hatchback' },
  { value: 'suv', label: 'SUV / Crossover' },
  { value: 'truck', label: 'Truck / Pickup' },
  { value: 'van', label: 'Van / Bus' },
  { value: 'motorcycle', label: 'Motorcycle' },
];

// Shown when the pricing table can't be reached; the admin types the total
const FALLBACK_TIERS = [
  { service_type: 'standard', name: 'Standard', base_price: 0, enclosed_addon: 0 },
  { service_type: 'express', name: 'Express', base_price: 0, enclosed_addon: 0 },
  { service_type: 'whiteGlove', name: 'White Glove', base_price: 0, enclosed_addon: 0 },
];

const PAYMENT_CHANNELS = [
  { value: 'cash', label: 'Cash' },
  { value: 'transfer', label: 'Bank transfer' },
  { value: 'pos', label: 'POS / card' },
  { value: 'other', label: 'Other' },
];

const money = (value) => {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
};
const moneyText = (value) => (value ? money(value).toLocaleString('en-US') : '');

/** Tomorrow at 09:00, in the format a datetime-local input wants. */
function defaultPickupAt() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const EMPTY_POINT = { address: '', lat: null, lng: null };

/** Google wants a UUID v4 for a search session. */
function sessionToken() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function Labelled({ label, hint, className = '', children }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <span className="text-[13px] font-medium text-white">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-white/50">{hint}</span>}
    </div>
  );
}

function Group({ icon: Icon, title, aside, children }) {
  return (
    <SurfaceCard radius="rounded-[22px]" className="p-4 flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-white">
          <Icon size={15} strokeWidth={2.4} className="text-accent" />
          <Eyebrow className="text-white/70">{title}</Eyebrow>
        </div>
        {aside}
      </div>
      {children}
    </SurfaceCard>
  );
}

function MoneyInput({ value, onChange, label, className = '', ...props }) {
  return (
    <div className="relative">
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-white/45 pointer-events-none">
        ₦
      </span>
      <Input
        {...props}
        value={value}
        onChange={(e) => onChange(moneyText(e.target.value))}
        aria-label={label}
        inputMode="numeric"
        className={`pl-9 tabular-nums ${className}`}
      />
    </div>
  );
}

/**
 * Address box that suggests places as the admin types and keeps the
 * coordinates of the one they pick, so the job lands on the maps. Typing
 * again clears the pin: the text no longer matches the point.
 */
function AddressField({ label, placeholder, value, onChange }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState('idle');
  const session = useRef(null);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const runSearch = (text) => {
    clearTimeout(timer.current);
    if (text.trim().length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }
    timer.current = setTimeout(async () => {
      if (!session.current) session.current = sessionToken();
      setState('searching');
      try {
        const hits = await searchAddresses(text, session.current);
        setResults(hits);
        setOpen(true);
        setState(hits.length === 0 ? 'empty' : 'idle');
      } catch {
        setResults([]);
        setOpen(false);
        setState('unavailable');
      }
    }, 350);
  };

  const type = (text) => {
    onChange({ address: text, lat: null, lng: null });
    runSearch(text);
  };

  const pick = async (hit) => {
    const typed = [hit.name, hit.details].filter(Boolean).join(', ');
    setOpen(false);
    setState('resolving');
    try {
      const place = await resolveAddress(hit.placeId, session.current);
      onChange({ address: place.address || typed, lat: place.lat, lng: place.lng });
      // Google bills the search and this pick as one session; the next search starts a new one
      session.current = null;
      setState('idle');
    } catch {
      onChange({ address: typed, lat: null, lng: null });
      setState('idle');
    }
  };

  return (
    <Labelled label={label}>
      <div className="relative">
        <Input
          value={value.address}
          onChange={(e) => type(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          placeholder={placeholder}
          autoComplete="off"
        />
        {open && results.length > 0 && (
          <ul className="absolute z-10 left-0 right-0 top-[52px] max-h-[220px] overflow-y-auto scrollbar-thin rounded-[16px] border border-line bg-[rgb(24_24_24)] shadow-float py-1">
            {results.map((hit) => (
              <li key={hit.placeId}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(hit)}
                  className="w-full text-left px-3.5 py-2 cursor-pointer transition-colors hover:bg-white/8"
                >
                  <div className="flex items-center gap-2">
                    <Search size={13} className="shrink-0 text-white/35" />
                    <span className="text-[13px] font-medium text-white truncate">{hit.name}</span>
                  </div>
                  {hit.details && <div className="pl-[21px] text-[11px] text-white/50 truncate">{hit.details}</div>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="text-[11px] min-h-4">
        {state === 'searching' && <span className="text-white/45">Searching…</span>}
        {state === 'resolving' && <span className="text-white/45">Getting the exact spot…</span>}
        {state === 'empty' && <span className="text-white/45">No places matched. The address is saved as typed.</span>}
        {state === 'unavailable' && (
          <span className="text-warning">Address search is unavailable. The address is saved as typed, without a map pin.</span>
        )}
        {state === 'idle' &&
          (value.lat != null ? (
            <span className="text-accent-light tabular-nums">
              Pin set · {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
            </span>
          ) : (
            value.address && <span className="text-white/45">No map pin yet — pick a suggestion to set one.</span>
          ))}
      </div>
    </Labelled>
  );
}

/** Registered clients, searchable, so a repeat customer keeps one account. */
function ClientPicker({ clients, selectedId, onSelect }) {
  const [search, setSearch] = useState('');

  const matching = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.full_name, c.phone, c.email].some((v) => (v || '').toLowerCase().includes(q)),
    );
  }, [clients, search]);

  return (
    <div className="flex flex-col gap-2.5">
      {clients.length > 6 && (
        <SearchField value={search} onChange={setSearch} placeholder="Search clients…" />
      )}
      {clients.length === 0 ? (
        <p className="text-[12px] text-white/50">
          No clients have registered yet. Use “New client” to enter their details on the job.
        </p>
      ) : matching.length === 0 ? (
        <p className="text-[12px] text-white/50">No client matches that search.</p>
      ) : (
        <div role="radiogroup" aria-label="Client" className="flex flex-col gap-1.5 max-h-[232px] overflow-y-auto scrollbar-thin">
          {matching.map((client) => {
            const selected = client.id === selectedId;
            return (
              <button
                key={client.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onSelect(client.id)}
                className={`w-full flex items-center gap-2.5 p-2.5 text-left rounded-[16px] border cursor-pointer transition-colors ${
                  selected ? 'border-accent bg-accent/10' : 'border-line hover:border-white/20 hover:bg-white/[0.04]'
                }`}
              >
                <Avatar name={client.full_name} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-white truncate">{client.full_name}</div>
                  <div className="text-[11px] text-white/50 truncate tabular-nums">
                    {[client.phone, client.email].filter(Boolean).join(' · ') || 'No contact details'}
                  </div>
                </div>
                {client.booking_count > 0 && (
                  <Badge compact>
                    {client.booking_count} {client.booking_count === 1 ? 'job' : 'jobs'}
                  </Badge>
                )}
                {selected && <CircleCheck size={16} className="shrink-0 text-accent" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Enters a job the way a client's booking wizard would, in one admin form:
 * the price is editable, a driver can be put on it immediately, and payment
 * taken by cash or transfer is recorded as it happens.
 */
export function NewJobDialog({ onClose }) {
  const { drivers, jobs, fetchBookings, setSelectedJobId } = useAppContext();

  const [clientMode, setClientMode] = useState('registered');
  const [clientId, setClientId] = useState('');
  const [contact, setContact] = useState({ name: '', phone: '', email: '' });
  const [clients, setClients] = useState([]);

  const [vehicle, setVehicle] = useState({
    type: 'sedan', make: '', model: '', year: '', color: '', vin: '', value: '',
  });

  const [pickup, setPickup] = useState(EMPTY_POINT);
  const [dropoff, setDropoff] = useState(EMPTY_POINT);
  const [pickupAt, setPickupAt] = useState(defaultPickupAt);

  const [serviceType, setServiceType] = useState('standard');
  const [transportMode, setTransportMode] = useState('open');
  const [hasInsurance, setHasInsurance] = useState(false);
  const [tiers, setTiers] = useState(FALLBACK_TIERS);
  const [insurancePct, setInsurancePct] = useState(1.5);
  const [pricingFailed, setPricingFailed] = useState(false);
  const [totalOverride, setTotalOverride] = useState(null);

  const [driverId, setDriverId] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('unpaid');
  const [paymentChannel, setPaymentChannel] = useState('cash');

  const [documents, setDocuments] = useState([]);
  const [uploading, setUploading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAdminClients()
      .then((rows) => setClients(rows || []))
      .catch((err) => console.error('Error loading clients:', err));

    fetchPricing()
      .then((rows) => {
        const configured = (rows || []).filter((r) => r.service_type);
        if (configured.length > 0) setTiers(configured);
        else setPricingFailed(true);
      })
      .catch((err) => {
        console.error('Error loading pricing:', err);
        setPricingFailed(true);
      });

    fetchInsuranceSettings()
      .then((data) => {
        const pct = Number(data?.insurance_percentage);
        if (Number.isFinite(pct)) setInsurancePct(pct);
      })
      .catch((err) => console.error('Error loading insurance settings:', err));
  }, []);

  const driverOptions = useMemo(() => driverWorkloads(drivers, jobs), [drivers, jobs]);

  // Same arithmetic as the client app's review step
  const tier = tiers.find((t) => t.service_type === serviceType) ?? tiers[0];
  const basePrice = Math.round(Number(tier?.base_price) || 0);
  const enclosedAddon = transportMode === 'enclosed' ? Math.round(Number(tier?.enclosed_addon) || 0) : 0;
  const vehicleValue = money(vehicle.value);
  const insuranceFee = hasInsurance && vehicleValue > 0 ? Math.round(vehicleValue * (insurancePct / 100)) : 0;
  const tariffTotal = basePrice + enclosedAddon + insuranceFee;
  const total = totalOverride === null ? tariffTotal : money(totalOverride);
  const overridden = totalOverride !== null && total !== tariffTotal;

  const attachDocuments = async (files) => {
    setError('');
    setUploading(true);
    try {
      for (const file of files) {
        if (file.size > 8 * 1024 * 1024) {
          throw new Error(`${file.name} is larger than 8 MB.`);
        }
        const dataUri = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
          reader.readAsDataURL(file);
        });
        const url = await uploadDocument(dataUri, file.name);
        setDocuments((docs) => [...docs, { name: file.name, url }]);
      }
    } catch (err) {
      setError(err.message || 'Could not attach that file.');
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    const name = contact.name.trim();
    if (clientMode === 'registered' && !clientId) {
      setError('Pick the client this job is for, or switch to “New client”.');
      return;
    }
    if (clientMode === 'new' && !name) {
      setError("Enter the client's name.");
      return;
    }
    if (!pickup.address.trim() || !dropoff.address.trim()) {
      setError('Both the pickup and the drop-off address are needed.');
      return;
    }
    if (total <= 0) {
      setError('Set the total the client is being charged.');
      return;
    }
    const scheduled = pickupAt ? new Date(pickupAt) : null;
    if (scheduled && Number.isNaN(scheduled.getTime())) {
      setError('That pickup date and time could not be read.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const { booking } = await createAdminBooking({
        userId: clientMode === 'registered' ? clientId : null,
        contactName: clientMode === 'new' ? name : '',
        contactPhone: clientMode === 'new' ? contact.phone.trim() : '',
        contactEmail: clientMode === 'new' ? contact.email.trim() : '',
        pickupAddress: pickup.address.trim(),
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffAddress: dropoff.address.trim(),
        dropoffLat: dropoff.lat,
        dropoffLng: dropoff.lng,
        pickupDateTime: scheduled ? scheduled.toISOString() : null,
        serviceType,
        transportMode,
        vehicleType: vehicle.type,
        vehicleMake: vehicle.make.trim(),
        vehicleModel: vehicle.model.trim(),
        vehicleYear: vehicle.year.trim(),
        vehicleColor: vehicle.color.trim(),
        vehicleVin: vehicle.vin.trim(),
        vehicleValue,
        hasInsurance,
        basePrice,
        insuranceFee,
        totalAmount: total,
        driverId: driverId || null,
        paymentStatus,
        paymentChannel: paymentStatus === 'paid' ? paymentChannel : '',
        documentPaths: documents.map((d) => d.url),
      });

      await fetchBookings();
      onClose();
      if (booking?.id) setSelectedJobId(booking.id);
    } catch (err) {
      setError(err.message || 'The job could not be created. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      eyebrow="Added by dispatch"
      title="New job"
      width="max-w-[880px]"
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-[13px] text-white/55 max-md:basis-full">
            Charging <span className="font-bold text-white tabular-nums">{formatNaira(total)}</span>
            {driverId && ' · driver assigned on creation'}
          </span>
          <Button variant="glass" onClick={onClose}>Cancel</Button>
          <Button icon={CircleCheck} onClick={submit} loading={saving} disabled={uploading}>
            {saving ? 'Creating…' : 'Create job'}
          </Button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        {/* ── Client ───────────────────────────────────────────────── */}
        <Group
          icon={UserRound}
          title="Client"
          aside={
            <SegmentedControl
              value={clientMode}
              onChange={(mode) => { setClientMode(mode); setError(''); }}
              options={[
                { value: 'registered', label: 'Registered' },
                { value: 'new', label: 'New client' },
              ]}
            />
          }
        >
          {clientMode === 'registered' ? (
            <ClientPicker
              clients={clients}
              selectedId={clientId}
              onSelect={(id) => { setClientId(id); setError(''); }}
            />
          ) : (
            <div className="flex flex-col gap-3">
              <Field label="Full name">
                <Input
                  value={contact.name}
                  onChange={(e) => setContact({ ...contact, name: e.target.value })}
                  placeholder="e.g. Chinedu Okafor"
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Phone">
                  <Input
                    value={contact.phone}
                    onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                    placeholder="0803…"
                    inputMode="tel"
                    className="tabular-nums"
                  />
                </Field>
                <Field label="Email" hint="Optional">
                  <Input
                    value={contact.email}
                    onChange={(e) => setContact({ ...contact, email: e.target.value })}
                    placeholder="name@example.com"
                    inputMode="email"
                  />
                </Field>
              </div>
              <p className="text-[12px] text-white/45">
                Saved on the job itself. The client won't see it in the app, and status emails go
                only to registered accounts.
              </p>
            </div>
          )}
        </Group>

        {/* ── Vehicle ──────────────────────────────────────────────── */}
        <Group icon={Car} title="Vehicle">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" className="sm:col-span-2">
              <Select value={vehicle.type} onChange={(e) => setVehicle({ ...vehicle, type: e.target.value })}>
                {VEHICLE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Make">
              <Input value={vehicle.make} onChange={(e) => setVehicle({ ...vehicle, make: e.target.value })} placeholder="Toyota" />
            </Field>
            <Field label="Model">
              <Input value={vehicle.model} onChange={(e) => setVehicle({ ...vehicle, model: e.target.value })} placeholder="Camry" />
            </Field>
            <Field label="Year">
              <Input
                value={vehicle.year}
                onChange={(e) => setVehicle({ ...vehicle, year: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                placeholder="2021"
                inputMode="numeric"
                className="tabular-nums"
              />
            </Field>
            <Field label="Colour">
              <Input value={vehicle.color} onChange={(e) => setVehicle({ ...vehicle, color: e.target.value })} placeholder="Silver" />
            </Field>
            <Field label="VIN" hint="Optional">
              <Input
                value={vehicle.vin}
                onChange={(e) =>
                  setVehicle({
                    ...vehicle,
                    // A VIN is 17 characters, always upper case, and never
                    // contains I, O or Q
                    vin: e.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '').slice(0, 17),
                  })
                }
                maxLength={17}
                placeholder="17-character chassis number"
              />
            </Field>
            <Field label="Worth" hint="Sets the insurance fee">
              <MoneyInput value={vehicle.value} onChange={(v) => setVehicle({ ...vehicle, value: v })} label="Vehicle worth" />
            </Field>
          </div>
        </Group>

        {/* ── Route ────────────────────────────────────────────────── */}
        <Group icon={MapPin} title="Route">
          <AddressField label="Pickup" placeholder="Where the vehicle is collected" value={pickup} onChange={setPickup} />
          <AddressField label="Drop-off" placeholder="Where it is delivered" value={dropoff} onChange={setDropoff} />
          <Field label="Pickup date & time">
            <Input type="datetime-local" value={pickupAt} onChange={(e) => setPickupAt(e.target.value)} />
          </Field>
        </Group>

        {/* ── Service & price ──────────────────────────────────────── */}
        <Group icon={Banknote} title="Service & price">
          <Labelled label="Service level">
            <SegmentedControl
              value={serviceType}
              onChange={setServiceType}
              options={tiers.map((t) => ({ value: t.service_type, label: t.name }))}
            />
          </Labelled>

          <Labelled label="Transport">
            <SegmentedControl
              value={transportMode}
              onChange={setTransportMode}
              options={[
                { value: 'open', label: 'Open carrier' },
                { value: 'enclosed', label: 'Enclosed' },
              ]}
            />
          </Labelled>

          <button
            type="button"
            role="switch"
            aria-checked={hasInsurance}
            onClick={() => setHasInsurance((on) => !on)}
            className={`flex items-center gap-3 p-3 text-left rounded-[16px] border cursor-pointer transition-colors ${
              hasInsurance ? 'border-accent bg-accent/10' : 'border-line hover:border-white/20'
            }`}
          >
            <ShieldCheck size={18} className={hasInsurance ? 'text-accent' : 'text-white/45'} />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-semibold text-white">Insure this vehicle</span>
              <span className="block text-[11px] text-white/55 tabular-nums">
                {insurancePct}% of the vehicle's worth
                {hasInsurance && vehicleValue === 0 && ' — enter the worth to price it'}
              </span>
            </span>
            <span className="text-[13px] font-bold text-white tabular-nums">{formatNaira(insuranceFee)}</span>
          </button>

          {pricingFailed && (
            <Alert tone="warning">
              The pricing table couldn't be loaded, so enter the total yourself.
            </Alert>
          )}

          <div className="flex flex-col gap-1.5 px-1 text-[12px] tabular-nums">
            <PriceLine label={`${tier?.name || 'Service'} base`} value={basePrice} />
            {enclosedAddon > 0 && <PriceLine label="Enclosed carrier" value={enclosedAddon} />}
            {insuranceFee > 0 && <PriceLine label="Insurance" value={insuranceFee} />}
          </div>

          <Labelled
            label="Total charged"
            hint={
              overridden
                ? `Tariff is ${formatNaira(tariffTotal)} — this job is priced by hand.`
                : 'Edit it to agree a different price with the client.'
            }
          >
            <div className="flex items-center gap-2">
              <MoneyInput
                value={totalOverride === null ? moneyText(tariffTotal) : totalOverride}
                onChange={setTotalOverride}
                label="Total charged"
                className="text-[16px] font-bold"
              />
              {overridden && (
                <Button variant="ghost" size="sm" onClick={() => setTotalOverride(null)}>Reset</Button>
              )}
            </div>
          </Labelled>
        </Group>

        {/* ── Driver ───────────────────────────────────────────────── */}
        <Group
          icon={Truck}
          title="Driver"
          aside={
            <span className="text-[11px] font-semibold text-white/45 tabular-nums">
              {driverOptions.filter((d) => !d.busy).length} of {driverOptions.length} free
            </span>
          }
        >
          {driverOptions.length === 0 ? (
            <p className="text-[12px] text-white/50">No drivers are registered yet.</p>
          ) : (
            <DriverPicker options={driverOptions} selectedId={driverId} onSelect={setDriverId} allowNone />
          )}
        </Group>

        {/* ── Payment & documents ──────────────────────────────────── */}
        <Group icon={FileText} title="Payment & documents">
          <Labelled label="Payment">
            <SegmentedControl
              value={paymentStatus}
              onChange={setPaymentStatus}
              options={[
                { value: 'unpaid', label: 'Not paid yet' },
                { value: 'paid', label: 'Already paid' },
              ]}
            />
          </Labelled>

          {paymentStatus === 'paid' && (
            <Field label="Taken by">
              <Select value={paymentChannel} onChange={(e) => setPaymentChannel(e.target.value)}>
                {PAYMENT_CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </Select>
            </Field>
          )}

          <Labelled label="Client documents" hint="Vehicle papers, authorisation letters — up to 8 MB each">
            <label
              className={`flex items-center justify-center gap-2 h-11 rounded-full border border-dashed border-line text-[13px] font-semibold text-white/70 transition-colors ${
                uploading ? 'opacity-60' : 'cursor-pointer hover:border-white/30 hover:text-white'
              }`}
            >
              <Paperclip size={15} strokeWidth={2.2} />
              {uploading ? 'Uploading…' : 'Attach files'}
              <input
                type="file"
                multiple
                accept="image/*,application/pdf"
                disabled={uploading}
                className="hidden"
                onChange={(e) => {
                  const files = [...e.target.files];
                  e.target.value = '';
                  if (files.length > 0) attachDocuments(files);
                }}
              />
            </label>
          </Labelled>

          {documents.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {documents.map((doc, idx) => (
                <span
                  key={doc.url}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-surface-variant text-[11px] font-semibold text-white/85"
                >
                  <span className="max-w-[160px] truncate">{doc.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${doc.name}`}
                    onClick={() => setDocuments((docs) => docs.filter((_, i) => i !== idx))}
                    className="grid place-items-center size-5 rounded-full text-white/50 cursor-pointer transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X size={12} strokeWidth={2.6} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </Group>
      </div>
    </Dialog>
  );
}

function PriceLine({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-white/55">{label}</span>
      <span className="font-semibold text-white">{formatNaira(value)}</span>
    </div>
  );
}
