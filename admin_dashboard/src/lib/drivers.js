import { ACTIVE } from './status';

/** Work a driver still has to finish, most demanding first. */
const BUSY_ORDER = ['inTransit', 'pickedUp', 'confirmed', 'assigned'];

/**
 * How a driver reads on the assignment list. `free` is last so the lookup
 * covers every state returned by driverWorkloads().
 */
export const DRIVER_STATE = {
  inTransit: { label: 'In transit',        tone: 'live',    pulse: true  },
  pickedUp:  { label: 'Carrying vehicle',  tone: 'info',    pulse: false },
  confirmed: { label: 'Heading to pickup', tone: 'info',    pulse: false },
  assigned:  { label: 'Yet to accept',     tone: 'warning', pulse: false },
  free:      { label: 'Available',         tone: 'success', pulse: false },
};

export const driverStateOf = (state) => DRIVER_STATE[state] ?? DRIVER_STATE.free;

/** True once the driver is out on a job, as opposed to merely assigned one. */
export const isOnTheRoad = (state) => ACTIVE.includes(state);

/**
 * Drivers with the open jobs each one is already carrying, so dispatch can
 * see who is in transit before handing them another vehicle. Free drivers
 * come first, then the least busy.
 *
 * `excludeJobId` leaves the booking being assigned out of the workload and
 * flags its current driver instead.
 */
export function driverWorkloads(drivers = [], jobs = [], { excludeJobId = null } = {}) {
  const byDriver = new Map();
  const put = (id, seed) => {
    if (!byDriver.has(id)) byDriver.set(id, { id, jobs: [], onThisJob: false, ...seed });
    return byDriver.get(id);
  };

  for (const d of drivers) {
    put(d.id, { name: d.full_name || 'Driver', phone: d.phone || null, company: d.partner_name || null });
  }

  // A driver can hold jobs while missing from the drivers list (e.g. a
  // partner's driver who was removed), so jobs can introduce one too
  for (const job of jobs) {
    if (!job.driverId) continue;
    const entry = put(job.driverId, {
      name: job.driverName || 'Unknown driver',
      phone: job.driverPhone || null,
      company: null,
    });
    if (excludeJobId && job.id === excludeJobId) {
      entry.onThisJob = true;
      continue;
    }
    if (BUSY_ORDER.includes(job.status)) entry.jobs.push(job);
  }

  return [...byDriver.values()]
    .map((entry) => {
      const jobsByUrgency = [...entry.jobs].sort(
        (a, b) => BUSY_ORDER.indexOf(a.status) - BUSY_ORDER.indexOf(b.status),
      );
      const state = jobsByUrgency[0]?.status ?? 'free';
      return { ...entry, jobs: jobsByUrgency, state, busy: state !== 'free' };
    })
    .sort(
      (a, b) =>
        BUSY_ORDER.indexOf(a.state) - BUSY_ORDER.indexOf(b.state) ||
        a.jobs.length - b.jobs.length ||
        a.name.localeCompare(b.name),
    );
}
