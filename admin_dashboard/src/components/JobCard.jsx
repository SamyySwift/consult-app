import React, { useState } from 'react';
import { ShieldCheck, UserRound } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { formatNaira, shortRef, vehicleName } from '../lib/format';
import { ACTIVE, STAGE_COUNT, statusOf } from '../lib/status';
import {
  Badge,
  FlatChip,
  IconTile,
  Lightbox,
  PhotoThumb,
  Route,
  SegmentProgressBar,
  StatusBadge,
  SurfaceCard,
  vehicleIcon,
} from './ui';

const PAYMENT_STATES = {
  paid: { label: 'Paid', tone: 'success' },
  pending: { label: 'Checkout open', tone: 'warning' },
  unpaid: { label: 'Unpaid', tone: 'neutral' },
};

/** One labelled figure in the card's money panel. */
function MoneyRow({ label, value, muted = false, accent = false }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[12px] text-white/50">{label}</span>
      <span
        className={`text-[12px] font-semibold tabular-nums ${
          muted ? 'text-white/35' : accent ? 'text-accent-light' : 'text-white/85'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

/** Dispatch board card, laid out like the client's booking tile. */
export function JobCard({ job, index }) {
  const { setSelectedJobId } = useAppContext();
  const { stage } = statusOf(job.status);
  const unassigned = !job.driverId;
  // Photos the client attached when booking, straight on the card
  const photos = job.vehiclePhotos || [];
  // A charge is only ever recorded once Paystack confirms the full booking
  // total, so a paid job has paid exactly totalAmount — there is no part-payment
  const isPaid = job.paymentStatus === 'paid';
  const payment = PAYMENT_STATES[job.paymentStatus] || PAYMENT_STATES.unpaid;
  const insured = job.hasInsurance && job.insuranceFee > 0;
  const [viewerIndex, setViewerIndex] = useState(null);

  // The rest of the card opens the job drawer, so a photo must not
  const openPhoto = (event, startIndex) => {
    event.stopPropagation();
    setViewerIndex(startIndex);
  };

  return (
    <>
      <SurfaceCard
        radius="rounded-[26px]"
        className="p-[18px] flex flex-col gap-4 animate-enter"
        style={{ animationDelay: `${Math.min(index, 12) * 50}ms` }}
        onClick={() => setSelectedJobId(job.id)}
      >
        <div className="flex items-start gap-3">
          <IconTile icon={vehicleIcon(job.vehicle.type)} accent={ACTIVE.includes(job.status)} />
          <div className="flex-1 min-w-0">
            <div className="text-[16px] font-bold text-white truncate">{vehicleName(job)}</div>
            <div className="mt-0.5 text-[12px] text-white/55 truncate">
              <span className="tabular-nums">#{shortRef(job.id)}</span> · {job.customerName}
            </div>
          </div>
          <StatusBadge status={job.status} compact />
        </div>

        {photos.length > 0 && (
          <div className="flex gap-2 overflow-x-auto scrollbar-none">
            {photos.map((url, i) => (
              <PhotoThumb
                key={i}
                src={url}
                alt={`Vehicle photo ${i + 1}`}
                label={`View vehicle photo ${i + 1} of ${photos.length}`}
                width={64}
                height={48}
                radius={10}
                fit="contain"
                onClick={(event) => openPhoto(event, i)}
              />
            ))}
          </div>
        )}

        <Route pickup={job.pickup.address} dropoff={job.dropoff.address} />

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-white/55">
              Journey <span className="font-semibold text-white">{stage} of {STAGE_COUNT}</span>
            </span>
            <FlatChip>{job.serviceType}</FlatChip>
          </div>
          <SegmentProgressBar total={STAGE_COUNT} filled={stage} error={job.status === 'cancelled'} />
        </div>

        {/* What this job is worth, and whether the money is actually in */}
        <div className="flex flex-col gap-2 rounded-[16px] border border-white/8 bg-white/[0.03] px-3.5 py-3">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
                {isPaid ? 'Amount paid' : 'Amount due'}
              </div>
              <div className={`mt-1 text-[19px] font-extrabold leading-none tabular-nums ${isPaid ? 'text-white' : 'text-white/65'}`}>
                {formatNaira(job.totalAmount)}
              </div>
            </div>
            <Badge tone={payment.tone} compact>
              {payment.label}
            </Badge>
          </div>

          <div className="flex flex-col gap-1 border-t border-white/8 pt-2">
            <MoneyRow
              label="Vehicle value"
              value={job.vehicleValue > 0 ? formatNaira(job.vehicleValue) : 'Not stated'}
              muted={!job.vehicleValue}
            />
            <MoneyRow
              label="Insurance fee"
              value={insured ? formatNaira(job.insuranceFee) : 'Not insured'}
              muted={!insured}
              accent={insured}
            />
          </div>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className={`flex items-center gap-1.5 text-[12px] min-w-0 truncate ${unassigned ? 'text-white/40' : 'text-white/60'}`}>
            <UserRound size={13} strokeWidth={2.2} className="shrink-0" />
            {job.driverName}
          </div>
          <div className="flex gap-1.5 shrink-0">
            <FlatChip>{job.transportMode === 'Enclosed Transport' ? 'Enclosed' : 'Open'}</FlatChip>
            {job.hasInsurance && (
              <FlatChip icon={ShieldCheck} accent>
                Insured
              </FlatChip>
            )}
          </div>
        </div>
      </SurfaceCard>

      {/* Outside the card on purpose: a portal's clicks still bubble through
          the React tree, and inside the card they would open the job drawer. */}
      {viewerIndex !== null && (
        <Lightbox
          items={photos.map((url, i) => ({
            url,
            label: `Vehicle photo ${i + 1} of ${photos.length}`,
          }))}
          startIndex={viewerIndex}
          title={`${vehicleName(job)} · #${shortRef(job.id)}`}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </>
  );
}
