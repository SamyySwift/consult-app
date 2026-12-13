import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Banknote,
  CalendarClock,
  Car,
  CircleCheck,
  CircleDot,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Flag,
  MapPin,
  Package,
  Palette,
  Phone,
  Printer,
  Receipt,
  ShieldCheck,
  Tag,
  Truck,
  UserCheck,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { assignDriver, downloadOrderPdf, fetchBookingMedia, updateBookingStatus } from '../lib/api';
import { formatNaira, shortRef, vehicleName } from '../lib/format';
import { ACTIVE } from '../lib/status';
import { driverStateOf, driverWorkloads } from '../lib/drivers';
import { DriverPicker } from './DriverPicker';
import { JobExpenses } from './JobExpenses';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  Eyebrow,
  GlassIconButton,
  IconTile,
  KeyValueRow,
  Lightbox,
  PhotoThumb,
  SearchField,
  StatusBadge,
  SurfaceCard,
  vehicleIcon,
} from './ui';

function Section({ title, aside, children }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3 px-1">
        <Eyebrow>{title}</Eyebrow>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Rows({ children }) {
  return (
    <SurfaceCard radius="rounded-[20px]" className="px-4 py-1">
      {children}
    </SurfaceCard>
  );
}

function isImageFile(url = '') {
  const clean = url.split('?')[0].toLowerCase();
  return (
    clean.endsWith('.jpg') ||
    clean.endsWith('.jpeg') ||
    clean.endsWith('.png') ||
    clean.endsWith('.webp') ||
    clean.endsWith('.gif') ||
    clean.endsWith('.heic')
  );
}

function getFileExtension(url = '') {
  const clean = url.split('?')[0];
  const parts = clean.split('.');
  if (parts.length > 1) {
    return parts.pop().toUpperCase();
  }
  return 'FILE';
}

function getFileName(url = '') {
  try {
    const clean = url.split('?')[0];
    const segment = decodeURIComponent(clean.split('/').pop() || 'document');
    return segment.replace(/^\d+[-_]/, '');
  } catch {
    return 'document';
  }
}

/** Vertical version of the client's tracking timeline. */
function Timeline({ job }) {
  const steps = [
    { label: 'Job Created', time: job.createdAt, done: true, icon: ClipboardList },
    { label: 'Driver Assigned', time: job.assignedAt, done: !!job.assignedAt, icon: UserCheck },
    { label: 'Driver Confirmed', time: job.confirmedAt, done: !!job.confirmedAt, icon: BadgeCheck },
    { label: 'Vehicle Picked Up', time: job.pickedUpAt, done: !!job.pickedUpAt, icon: Package },
    { label: 'Delivered', time: job.completedAt, done: !!job.completedAt, icon: Flag },
  ];
  const lastDone = steps.reduce((acc, s, i) => (s.done ? i : acc), -1);
  const finished = job.status === 'completed' || job.status === 'cancelled';

  return (
    <ol className="flex flex-col px-1">
      {steps.map((step, i) => {
        const state = !step.done ? 'upcoming' : i === lastDone && !finished ? 'current' : 'done';
        const Icon = step.icon;
        const next = steps[i + 1];
        return (
          <li key={step.label} className="flex gap-3.5">
            <div className="flex flex-col items-center">
              <span
                className={`grid place-items-center w-10 rounded-full border shrink-0 ${
                  state === 'current'
                    ? 'h-14 gradient-accent border-transparent text-black shadow-glow-lg'
                    : state === 'done'
                      ? 'h-10 bg-accent/16 border-accent/45 text-accent-light'
                      : 'h-10 bg-white/5 border-white/10 text-white/40'
                }`}
              >
                <Icon size={17} strokeWidth={2.2} />
              </span>
              {next && (
                <span
                  className={`flex-1 min-h-4 my-1 border-l-2 ${
                    next.done ? 'border-dashed border-accent/70' : 'border-white/12'
                  }`}
                />
              )}
            </div>
            <div className={`min-w-0 pb-5 ${state === 'current' ? 'pt-3' : 'pt-1.5'}`}>
              <div className={`text-[14px] font-bold ${state === 'upcoming' ? 'text-white/45' : 'text-white'}`}>
                {step.label}
              </div>
              <div className={`mt-0.5 text-[12px] ${state === 'current' ? 'font-semibold text-accent' : 'text-white/55'}`}>
                {state === 'current' ? `Happening now · ${step.time}` : step.time || 'Pending'}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function DetailDrawer() {
  const { jobs, drivers, selectedJobId, setSelectedJobId, fetchBookings } = useAppContext();
  const listed = jobs.find(j => j.id === selectedJobId);

  // Media arrive at pickup and sign-off, so reload them when the status moves
  const [media, setMedia] = useState(null);
  useEffect(() => {
    if (!selectedJobId) return;
    let cancelled = false;
    fetchBookingMedia(selectedJobId)
      .then(m => { if (!cancelled) setMedia({ id: selectedJobId, ...m }); })
      .catch(err => console.error('Error fetching booking media:', err));
    return () => { cancelled = true; };
  }, [selectedJobId, listed?.status]);

  const job = listed && media?.id === listed.id ? { ...listed, ...media } : listed;

  const isOpen = !!job;

  // Driver assignment state
  const [assignMode, setAssignMode] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  // Open photo viewer: { items, startIndex, title, light }
  const [viewer, setViewer] = useState(null);

  // Drivers with the jobs they already hold; this booking is left out so the
  // driver currently on it doesn't look busier than they are
  const driverOptions = useMemo(
    () => driverWorkloads(drivers, jobs, { excludeJobId: job?.id }),
    [drivers, jobs, job?.id],
  );
  const freeCount = driverOptions.filter((d) => !d.busy).length;
  const selectedDriver = driverOptions.find((d) => d.id === selectedDriverId) || null;
  const matchingDrivers = useMemo(() => {
    const q = driverSearch.trim().toLowerCase();
    if (!q) return driverOptions;
    return driverOptions.filter((d) =>
      [d.name, d.phone, d.company].some((v) => (v || '').toLowerCase().includes(q)),
    );
  }, [driverOptions, driverSearch]);

  // Every image the client attached, for stepping through them in the viewer
  const imageDocs = (job?.documents || []).filter(isImageFile);

  const closeDrawer = () => {
    setSelectedJobId(null);
    setAssignMode(false);
    setSelectedDriverId('');
    setAssignError('');
    setDriverSearch('');
    setShowDeliveryModal(false);
    setViewer(null);
  };

  // ── Manual driver assignment ──────────────────────────────────────────────
  const handleAssignDriver = async () => {
    if (!selectedDriverId) {
      setAssignError('Please select a driver first.');
      return;
    }
    setAssigning(true);
    setAssignError('');
    try {
      await assignDriver(job.dbId, selectedDriverId);
      await fetchBookings();
      setAssignMode(false);
      setSelectedDriverId('');
      setDriverSearch('');
    } catch (err) {
      setAssignError(err.message || 'Failed to assign driver. Please try again.');
    } finally {
      setAssigning(false);
    }
  };

  const handleAction = async (action) => {
    if (action === 'downloadOrder') {
      try {
        await downloadOrderPdf(job.dbId || job.id);
      } catch (err) {
        window.alert(err.message || 'Could not download the order.');
      }
      return;
    }

    if (action === 'viewReceipt') {
      setShowDeliveryModal(true);
      return;
    }
    if (action === 'assign') {
      setAssignMode(true);
      // Pre-select current driver if one is already assigned
      setSelectedDriverId(job.driverId || '');
      setAssignError('');
      setDriverSearch('');
      return;
    }
    if (action === 'cancel') {
      try {
        await updateBookingStatus(job.dbId, 'cancelled');
        await fetchBookings();
      } catch (err) {
        console.error('Cancel failed:', err);
      }
      closeDrawer();
      return;
    }

    // Status-update actions
    const statusMap = {
      markPickedUp:      'pickedUp',
      markInTransit:     'inTransit',
      markOutForDelivery:'outForDelivery',
      markDelivered:     'completed',
    };
    const newStatus = statusMap[action];
    if (!newStatus) return;

    try {
      await updateBookingStatus(job.dbId, newStatus);
      await fetchBookings();
    } catch (err) {
      console.error('Action failed:', err);
    }
  };

  const hasCondition =
    job && (job.pickupConditionDesc || job.pickupConditionImages?.length > 0 || job.pickupConditionAudio);
  const hasDelivery = job && (job.status === 'completed' || job.completedAt || job.clientSignatureBase64);

  return (
    <>
      <div
        className={`fixed inset-0 z-[199] bg-black/50 transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={closeDrawer}
      ></div>

      <aside
        aria-hidden={!isOpen}
        className={`fixed top-3 right-3 bottom-3 z-[200] w-drawer max-w-[calc(100vw-24px)] flex flex-col rounded-sheet border border-white/10 bg-[rgb(16_16_16/0.9)] backdrop-blur-[20px] shadow-float transition-transform duration-300 ease-out-cubic ${
          isOpen ? 'translate-x-0' : 'translate-x-[calc(100%+24px)]'
        }`}
      >
        {job && (
          <>
            <div className="flex items-start gap-3.5 px-6 pt-6 pb-5 border-b border-white/8 shrink-0">
              <IconTile icon={vehicleIcon(job.vehicle.type)} accent={ACTIVE.includes(job.status)} />
              <div className="flex-1 min-w-0">
                <div className="text-[12px] text-white/55 truncate">
                  <span className="tabular-nums">#{shortRef(job.id)}</span> · {job.serviceType}
                </div>
                <h2 className="mt-0.5 text-[20px] font-extrabold leading-tight tracking-[-0.3px] text-white">
                  {vehicleName(job)}
                </h2>
                <div className="mt-2.5">
                  <StatusBadge status={job.status} />
                </div>
              </div>
              <GlassIconButton icon={X} label="Close" size={40} onClick={closeDrawer} />
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-6 flex flex-col gap-7 scrollbar-thin">
              <Section title="Client & Driver">
                <Rows>
                  <KeyValueRow icon={UserRound} label="Client">{job.customerName}</KeyValueRow>
                  {job.createdByAdmin && (
                    <KeyValueRow icon={ClipboardList} label="Source" className="text-white/70">
                      Added by dispatch
                    </KeyValueRow>
                  )}
                  <KeyValueRow icon={Phone} label="Phone" className="text-white tabular-nums">{job.customerPhone}</KeyValueRow>
                  <KeyValueRow
                    icon={Truck}
                    label="Driver"
                    className={job.driverName === 'Unassigned' ? 'text-white/45 italic' : 'text-white'}
                  >
                    {job.driverName}
                  </KeyValueRow>
                </Rows>
              </Section>

              <Section title="Vehicle">
                <Rows>
                  <KeyValueRow icon={Car} label="Vehicle">{vehicleName(job)}</KeyValueRow>
                  <KeyValueRow icon={Palette} label="Colour">{job.vehicle.color}</KeyValueRow>
                  {job.vehicleValue > 0 && (
                    <KeyValueRow icon={Banknote} label="Worth" className="text-white tabular-nums">
                      {formatNaira(job.vehicleValue)}
                    </KeyValueRow>
                  )}
                  <KeyValueRow icon={Package} label="Transport">{job.transportMode}</KeyValueRow>
                  <KeyValueRow
                    icon={ShieldCheck}
                    label="Insurance"
                    className={job.hasInsurance ? 'text-accent-light' : 'text-white/45'}
                  >
                    {job.hasInsurance ? 'Covered' : 'None'}
                  </KeyValueRow>
                </Rows>
              </Section>

              {job.vehiclePhotos?.length > 0 && (
                <Section
                  title="Vehicle Photos"
                  aside={
                    <Badge tone="live" compact>
                      {job.vehiclePhotos.length} photo{job.vehiclePhotos.length > 1 ? 's' : ''}
                    </Badge>
                  }
                >
                  <SurfaceCard radius="rounded-[20px]" className="p-4">
                    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                      {job.vehiclePhotos.map((img, idx) => (
                        <PhotoThumb
                          key={idx}
                          src={img}
                          alt={`Vehicle photo ${idx + 1}`}
                          label={`View vehicle photo ${idx + 1} of ${job.vehiclePhotos.length}`}
                          width={104}
                          height={78}
                          radius={12}
                          fit="contain"
                          onClick={() =>
                            setViewer({
                              items: job.vehiclePhotos.map((url, i) => ({
                                url,
                                label: `Vehicle photo ${i + 1} of ${job.vehiclePhotos.length}`,
                              })),
                              startIndex: idx,
                              title: 'Vehicle photo',
                            })
                          }
                        />
                      ))}
                    </div>
                  </SurfaceCard>
                </Section>
              )}

              {job.documents && job.documents.length > 0 && (
                <Section
                  title={`Client Documents (${job.documents.length})`}
                  aside={<Badge tone="live" compact>{job.documents.length} file{job.documents.length > 1 ? 's' : ''}</Badge>}
                >
                  <div className="flex flex-col gap-2">
                    {job.documents.map((docUrl, idx) => {
                      const isImg = isImageFile(docUrl);
                      const ext = getFileExtension(docUrl);
                      const name = getFileName(docUrl);
                      return (
                        <SurfaceCard
                          key={idx}
                          radius="rounded-[16px]"
                          className="p-3 flex items-center gap-3 hover:bg-white/[0.04] transition-colors border border-white/8"
                        >
                          {isImg ? (
                            <PhotoThumb
                              src={docUrl}
                              alt={name}
                              label={`View ${name}`}
                              size={48}
                              radius={10}
                              fit="contain"
                              onClick={() =>
                                setViewer({
                                  items: imageDocs.map((url) => ({ url, label: getFileName(url) })),
                                  startIndex: imageDocs.indexOf(docUrl),
                                  title: 'Client document',
                                })
                              }
                            />
                          ) : (
                            <div className="size-12 rounded-[10px] bg-accent/10 border border-accent/20 flex flex-col items-center justify-center shrink-0">
                              <FileText size={18} className="text-accent" />
                              <span className="text-[9px] font-bold text-accent tracking-wider mt-0.5">{ext}</span>
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-white truncate" title={name}>{name}</p>
                            <p className="text-[11px] text-white/45 mt-0.5 uppercase tracking-wider">{ext} Document</p>
                          </div>
                          <a
                            href={docUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 rounded-full hover:bg-white/10 text-white/60 hover:text-white transition-colors shrink-0"
                            title="Open document in new tab"
                          >
                            <ExternalLink size={16} />
                          </a>
                        </SurfaceCard>
                      );
                    })}
                  </div>
                </Section>
              )}

              <Section title="Route">
                <Rows>
                  <KeyValueRow icon={CircleDot} label="Pickup">{job.pickup.address}</KeyValueRow>
                  {job.pickup.scheduledAt && (
                    <KeyValueRow icon={CalendarClock} label="Scheduled">{job.pickup.scheduledAt}</KeyValueRow>
                  )}
                  <KeyValueRow icon={MapPin} label="Drop-off">{job.dropoff.address}</KeyValueRow>
                </Rows>
              </Section>

              <Section title="Payment">
                <Rows>
                  <KeyValueRow icon={Banknote} label="Total" className="text-[16px] font-extrabold text-accent tabular-nums">
                    {formatNaira(job.totalAmount)}
                  </KeyValueRow>
                  {job.hasInsurance && job.insuranceFee > 0 && (
                    <KeyValueRow icon={ShieldCheck} label="Insurance fee" className="text-white tabular-nums">
                      {formatNaira(job.insuranceFee)}
                    </KeyValueRow>
                  )}
                  <KeyValueRow icon={Tag} label="Service">{job.serviceType}</KeyValueRow>
                  <KeyValueRow
                    icon={Receipt}
                    label="Paid"
                    className={job.paymentStatus === 'paid' ? 'text-success' : 'text-white/45'}
                  >
                    {job.paymentStatus === 'paid'
                      ? `Yes${job.paymentChannel ? ` · ${job.paymentChannel}` : ''}`
                      : 'Not yet'}
                  </KeyValueRow>
                </Rows>
              </Section>

              <JobExpenses key={job.id} job={job} />

              {hasCondition && (
                <Section
                  title="Pickup Condition"
                  aside={
                    job.pickupConditionImages?.length > 0 ? (
                      <Badge tone="live" compact>
                        {job.pickupConditionImages.length} photo{job.pickupConditionImages.length > 1 ? 's' : ''}
                      </Badge>
                    ) : null
                  }
                >
                  <SurfaceCard radius="rounded-[20px]" className="p-4 flex flex-col gap-4">
                    {job.pickupConditionDesc && (
                      <p className="text-[13px] leading-relaxed text-white/85">{job.pickupConditionDesc}</p>
                    )}
                    {job.pickupConditionImages?.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                        {job.pickupConditionImages.map((img, idx) => (
                          <PhotoThumb
                            key={idx}
                            src={img}
                            alt={`Pickup condition photo ${idx + 1}`}
                            label={`View pickup photo ${idx + 1} of ${job.pickupConditionImages.length}`}
                            width={104}
                            height={78}
                            radius={12}
                            fit="contain"
                            onClick={() =>
                              setViewer({
                                items: job.pickupConditionImages.map((url, i) => ({
                                  url,
                                  label: `Pickup condition · photo ${i + 1} of ${job.pickupConditionImages.length}`,
                                })),
                                startIndex: idx,
                              })
                            }
                          />
                        ))}
                      </div>
                    )}
                    {job.pickupConditionAudio && (
                      <audio controls src={job.pickupConditionAudio} className="w-full h-9" />
                    )}
                  </SurfaceCard>
                </Section>
              )}

              {hasDelivery && (
                <Section title="Delivery Record" aside={<Badge tone="success" compact>Delivered</Badge>}>
                  <Rows>
                    <KeyValueRow icon={CircleCheck} label="Delivered">{job.completedAt || 'Completed'}</KeyValueRow>
                    {job.clientAcknowledgedAt && (
                      <KeyValueRow icon={BadgeCheck} label="Signed off">{job.clientAcknowledgedAt}</KeyValueRow>
                    )}
                  </Rows>
                  {job.clientSignatureBase64 ? (
                    <button
                      type="button"
                      title="Click to view the signature full size"
                      onClick={() =>
                        setViewer({
                          items: [{ url: job.clientSignatureBase64, label: 'Client signature' }],
                          light: true,
                        })
                      }
                      className="flex items-center justify-center min-h-[96px] p-3 rounded-[20px] bg-white cursor-zoom-in transition-opacity hover:opacity-90"
                    >
                      <img src={job.clientSignatureBase64} alt="Client signature" className="max-h-20 object-contain" />
                    </button>
                  ) : (
                    <p className="px-1 text-[12px] italic text-white/45">No digital signature attached</p>
                  )}
                  <Button variant="glass" icon={FileText} className="w-full" onClick={() => setShowDeliveryModal(true)}>
                    View delivery receipt
                  </Button>
                </Section>
              )}

              <Section title="Job Timeline">
                <Timeline job={job} />
              </Section>
            </div>

            {/* ── Actions ─────────────────────────────────────────────── */}
            <div className="px-5 py-5 border-t border-white/8 shrink-0 flex flex-col gap-2.5">
              {assignMode ? (
                <SurfaceCard radius="rounded-[20px]" className="p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <Eyebrow>{job.driverId ? 'Reassign Driver' : 'Assign Driver'}</Eyebrow>
                    {driverOptions.length > 0 && (
                      <span className="text-[11px] font-semibold text-white/45 tabular-nums">
                        {freeCount} of {driverOptions.length} free
                      </span>
                    )}
                  </div>

                  {driverOptions.length > 6 && (
                    <SearchField
                      value={driverSearch}
                      onChange={setDriverSearch}
                      placeholder="Search drivers…"
                    />
                  )}

                  {driverOptions.length === 0 ? (
                    <p className="text-[12px] text-white/50">No drivers are registered yet.</p>
                  ) : matchingDrivers.length === 0 ? (
                    <p className="text-[12px] text-white/50">No driver matches that search.</p>
                  ) : (
                    <DriverPicker
                      options={matchingDrivers}
                      selectedId={selectedDriverId}
                      onSelect={(id) => { setSelectedDriverId(id); setAssignError(''); }}
                    />
                  )}

                  {selectedDriver?.busy && (
                    <Alert tone="warning">
                      <span className="font-bold">{driverStateOf(selectedDriver.state).label}</span> — this driver
                      already has {selectedDriver.jobs.length} other open{' '}
                      {selectedDriver.jobs.length === 1 ? 'job' : 'jobs'}.
                    </Alert>
                  )}

                  {assignError && <p className="text-[12px] text-error">{assignError}</p>}

                  <div className="flex gap-2">
                    <Button
                      className="flex-1"
                      onClick={handleAssignDriver}
                      disabled={!selectedDriverId}
                      loading={assigning}
                    >
                      {assigning ? 'Assigning…' : 'Confirm assignment'}
                    </Button>
                    <Button
                      variant="glass"
                      onClick={() => { setAssignMode(false); setAssignError(''); setDriverSearch(''); }}
                    >
                      Cancel
                    </Button>
                  </div>
                </SurfaceCard>
              ) : (
                <>
                  {/* The client's order, as sent to them — downloadable to forward on */}
                  <Button variant="glass" icon={Download} onClick={() => handleAction('downloadOrder')}>
                    Download order PDF
                  </Button>
                  {(job.status === 'pending' || job.status === 'assigned') && (
                    <>
                      <Button variant="glass" icon={UserPlus} onClick={() => handleAction('assign')}>
                        {job.driverId ? 'Reassign driver' : 'Assign driver'}
                      </Button>
                      <Button variant="dangerGhost" onClick={() => handleAction('cancel')}>
                        Cancel job
                      </Button>
                    </>
                  )}
                  {job.status === 'confirmed' && (
                    <>
                      <Button variant="glass" disabled>
                        Awaiting driver condition report
                      </Button>
                      <Button variant="glass" icon={UserPlus} onClick={() => handleAction('assign')}>
                        Reassign driver
                      </Button>
                      <Button variant="dangerGhost" onClick={() => handleAction('cancel')}>
                        Cancel job
                      </Button>
                    </>
                  )}
                  {job.status === 'pickedUp' && (
                    <Button icon={Truck} onClick={() => handleAction('markInTransit')}>
                      Mark in transit
                    </Button>
                  )}
                  {job.status === 'inTransit' && (
                    <>
                      <Button variant="glass" icon={MapPin} onClick={() => handleAction('markOutForDelivery')}>
                        Mark out for delivery
                      </Button>
                      <Button icon={CircleCheck} onClick={() => handleAction('markDelivered')}>
                        Mark as delivered
                      </Button>
                    </>
                  )}
                  {job.status === 'outForDelivery' && (
                    <Button icon={CircleCheck} onClick={() => handleAction('markDelivered')}>
                      Mark as delivered
                    </Button>
                  )}
                  {job.status === 'completed' && (
                    <Button variant="glass" icon={FileText} onClick={() => handleAction('viewReceipt')}>
                      View delivery record
                    </Button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </aside>

      {/* ── Official Delivery Receipt ──────────────────────────────────── */}
      {showDeliveryModal && job && (
        <Dialog
          eyebrow="Official proof of delivery"
          title={`Delivery Record #${shortRef(job.id)}`}
          width="max-w-lg"
          onClose={() => setShowDeliveryModal(false)}
          footer={
            <>
              <Button variant="glass" icon={Printer} onClick={() => window.print()}>
                Print receipt
              </Button>
              <Button onClick={() => setShowDeliveryModal(false)}>Close</Button>
            </>
          }
        >
          <Alert tone="success">
            <div className="font-bold">Delivery completed & verified</div>
            <div className="mt-0.5 text-[12px] font-normal text-white/60">Completed: {job.completedAt || 'Date recorded'}</div>
          </Alert>

          <SurfaceCard radius="rounded-[20px]" className="grid grid-cols-2 gap-4 p-4 text-[13px]">
            <ReceiptField label="Vehicle">{vehicleName(job)}</ReceiptField>
            <ReceiptField label="Service type">{job.serviceType} ({job.transportMode})</ReceiptField>
            <ReceiptField label="Client">{job.customerName} ({job.customerPhone})</ReceiptField>
            <ReceiptField label="Assigned driver">{job.driverName}</ReceiptField>
          </SurfaceCard>

          <SurfaceCard radius="rounded-[20px]" className="flex flex-col gap-3 p-4 text-[13px]">
            <ReceiptField label="Pickup origin">{job.pickup.address}</ReceiptField>
            <div className="border-t border-white/6" />
            <ReceiptField label="Drop-off destination">{job.dropoff.address}</ReceiptField>
          </SurfaceCard>

          <div className="flex flex-col gap-2.5">
            <Eyebrow className="px-1">Client digital signature</Eyebrow>
            {job.clientSignatureBase64 ? (
              <div className="flex flex-col items-center gap-2 p-4 rounded-[20px] bg-white">
                <button
                  type="button"
                  title="Click to view the signature full size"
                  onClick={() =>
                    setViewer({
                      items: [{ url: job.clientSignatureBase64, label: 'Client signature' }],
                      light: true,
                    })
                  }
                  className="cursor-zoom-in transition-opacity hover:opacity-85"
                >
                  <img src={job.clientSignatureBase64} alt="Client signature" className="max-h-24 object-contain" />
                </button>
                <div className="w-full pt-1 border-t border-gray-200 text-center text-[10px] text-gray-500">
                  Digitally signed by recipient on delivery • Verified by Full Speed Logistics
                </div>
              </div>
            ) : (
              <SurfaceCard radius="rounded-[20px]" className="p-4 text-center text-[12px] italic text-white/45">
                No digital signature image recorded for this booking.
              </SurfaceCard>
            )}
          </div>
        </Dialog>
      )}

      {/* ── Photo viewer ────────────────────────────────────── */}
      {viewer && (
        <Lightbox
          items={viewer.items}
          startIndex={viewer.startIndex || 0}
          title={viewer.title}
          light={viewer.light}
          onClose={() => setViewer(null)}
        />
      )}
    </>
  );
}

function ReceiptField({ label, children }) {
  return (
    <div className="min-w-0">
      <div className="mb-0.5 text-[12px] text-white/50">{label}</div>
      <div className="font-semibold text-white break-words">{children}</div>
    </div>
  );
}
