import { Check, UserX } from 'lucide-react';
import { driverStateOf } from '../lib/drivers';
import { vehicleName } from '../lib/format';
import { Avatar, Badge, FlatChip } from './ui';

/**
 * Driver rows for assignment. Each one carries what the driver is already
 * doing, so a vehicle isn't handed to someone mid-delivery by accident.
 * Options come from driverWorkloads(). With `allowNone` the list starts with
 * a row that leaves the job unassigned.
 */
export function DriverPicker({ options, selectedId, onSelect, allowNone = false, className = '' }) {
  return (
    <div
      role="radiogroup"
      aria-label="Driver"
      className={`flex flex-col gap-1.5 max-h-[268px] overflow-y-auto scrollbar-thin ${className}`}
    >
      {allowNone && (
        <Row selected={!selectedId} onClick={() => onSelect('')}>
          <span className="grid place-items-center size-[34px] shrink-0 rounded-full bg-surface-variant text-white/50">
            <UserX size={16} strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-white">Leave unassigned</div>
            <div className="text-[11px] text-white/50">The job waits on the dispatch board</div>
          </div>
          {!selectedId && <Check size={15} strokeWidth={3} className="shrink-0 text-accent" />}
        </Row>
      )}

      {options.map((driver) => {
        const state = driverStateOf(driver.state);
        const selected = driver.id === selectedId;
        const busiest = driver.jobs[0];
        return (
          <Row key={driver.id} selected={selected} onClick={() => onSelect(driver.id)}>
            <Avatar name={driver.name} size={34} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[13px] font-semibold text-white truncate">{driver.name}</span>
                {driver.onThisJob && <FlatChip accent>On this job</FlatChip>}
              </div>
              <div className="text-[11px] text-white/50 truncate tabular-nums">
                {[driver.phone, driver.company].filter(Boolean).join(' · ') || 'No phone on file'}
              </div>
              {busiest && (
                <div className="mt-1 text-[11px] text-white/65 truncate">
                  {driver.jobs.length} open {driver.jobs.length === 1 ? 'job' : 'jobs'} ·{' '}
                  {vehicleName(busiest)} → {busiest.dropoff.address}
                </div>
              )}
            </div>
            <div className="shrink-0 flex items-center gap-1.5">
              {selected && <Check size={15} strokeWidth={3} className="text-accent" />}
              <Badge tone={state.tone} pulse={state.pulse} compact>{state.label}</Badge>
            </div>
          </Row>
        );
      })}
    </div>
  );
}

function Row({ selected, onClick, children }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`w-full flex items-start gap-2.5 p-2.5 text-left rounded-[16px] border cursor-pointer transition-colors ${
        selected ? 'border-accent bg-accent/10' : 'border-line hover:border-white/20 hover:bg-white/[0.04]'
      }`}
    >
      {children}
    </button>
  );
}
