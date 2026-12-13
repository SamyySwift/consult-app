import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { fetchExpenses } from '../lib/api';
import { isoDay } from '../lib/expenses';
import { formatNaira, shortRef, vehicleName } from '../lib/format';
import {
  Alert,
  Button,
  EmptyRow,
  Loading,
  Pagination,
  SegmentedControl,
  StatsStrip,
  StatusBadge,
  SurfaceCard,
  TableCard,
  Td,
  Th,
  Tr,
  usePagination,
} from '../components/ui';
import { useElementSize } from '../components/ui/hooks';

// Validated against the dark surface (CVD ΔE 29.9, both ≥ 3:1)
const REVENUE = '#FF5A1F';
const EXPENSES = '#448AFF';

const WINDOWS = [
  { value: 6, label: '6 months' },
  { value: 12, label: '12 months' },
];

const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthLabel = (key, withYear = false) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
};

/** ₦0, ₦500K, ₦1.5M: axis ticks and tight labels. */
const compactNaira = (n) => {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}₦${+(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}₦${+(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}₦${+(abs / 1e3).toFixed(0)}K`;
  return `${sign}₦${abs}`;
};

/**
 * Money in (what clients were charged for jobs that weren't cancelled) against
 * money out (recorded expenses), month by month, and what each job made.
 */
export function EarningsView() {
  const { jobs, setSelectedJobId } = useAppContext();
  const [months, setMonths] = useState(6);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const monthKeys = useMemo(() => {
    const now = new Date();
    return Array.from({ length: months }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1)));
  }, [months]);
  const fromDay = useMemo(() => {
    const [y, m] = monthKeys[0].split('-').map(Number);
    return isoDay(new Date(y, m - 1, 1));
  }, [monthKeys]);

  const load = useCallback(async () => {
    setError('');
    try {
      setExpenses(await fetchExpenses({ from: fromDay }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [fromDay]);

  useEffect(() => {
    load();
  }, [load]);

  const windowJobs = useMemo(
    () => jobs.filter((j) => j.status !== 'cancelled' && j.createdAtRaw && new Date(j.createdAtRaw) >= new Date(`${fromDay}T00:00:00`)),
    [jobs, fromDay],
  );

  const rows = useMemo(() => {
    const byMonth = new Map(monthKeys.map((k) => [k, { key: k, revenue: 0, trip: 0, company: 0 }]));
    windowJobs.forEach((j) => {
      const row = byMonth.get(monthKey(new Date(j.createdAtRaw)));
      if (row) row.revenue += j.totalAmount || 0;
    });
    expenses.forEach((e) => {
      const row = byMonth.get(e.spent_on.slice(0, 7));
      if (row) row[e.kind === 'trip' ? 'trip' : 'company'] += Number(e.amount) || 0;
    });
    return [...byMonth.values()].map((r) => ({ ...r, expenses: r.trip + r.company, profit: r.revenue - r.trip - r.company }));
  }, [monthKeys, windowJobs, expenses]);

  const totals = rows.reduce(
    (t, r) => ({ revenue: t.revenue + r.revenue, expenses: t.expenses + r.expenses, profit: t.profit + r.profit }),
    { revenue: 0, expenses: 0, profit: 0 },
  );
  const margin = totals.revenue ? Math.round((totals.profit / totals.revenue) * 100) : 0;

  // Trip expenses per job, for the job table
  const jobRows = useMemo(() => {
    const spent = new Map();
    expenses.forEach((e) => {
      if (e.booking_id) spent.set(e.booking_id, (spent.get(e.booking_id) || 0) + Number(e.amount || 0));
    });
    return windowJobs.map((j) => {
      const cost = spent.get(j.id) || 0;
      return { job: j, cost, profit: j.totalAmount - cost };
    });
  }, [windowJobs, expenses]);
  const pager = usePagination(jobRows, { pageSize: 15, resetKey: String(months) });

  if (loading) return <Loading label="Loading earnings…" />;

  return (
    <div className="flex flex-col gap-5 px-4 md:px-8 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-white/55">
          Revenue is what clients were charged for jobs booked in the month, cancelled jobs left out.
        </p>
        <SegmentedControl value={months} onChange={setMonths} options={WINDOWS} />
      </div>

      {error && (
        <Alert tone="error" action={<Button variant="ghost" size="sm" onClick={load}>Retry</Button>}>
          Couldn't load expenses: {error}
        </Alert>
      )}

      <StatsStrip
        items={[
          { label: 'Revenue', value: formatNaira(totals.revenue) },
          { label: 'Expenses', value: formatNaira(totals.expenses) },
          { label: 'Profit', value: formatNaira(totals.profit), tone: totals.profit >= 0 ? 'text-success' : 'text-error' },
          { label: 'Margin', value: `${margin}%` },
        ]}
      />

      <SurfaceCard className="p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold text-white">Revenue and expenses by month</h2>
            <p className="text-[12px] text-white/50 mt-0.5">Last {months} months · naira</p>
          </div>
          <div className="flex items-center gap-4 text-[12px] text-white/80">
            <LegendKey color={REVENUE} label="Revenue" />
            <LegendKey color={EXPENSES} label="Expenses" />
          </div>
        </div>
        <MonthlyColumns rows={rows} />
      </SurfaceCard>

      <TableCard fill={false}>
        <thead>
          <tr>
            <Th>Month</Th>
            <Th className="text-right">Revenue</Th>
            <Th className="text-right">Trip expenses</Th>
            <Th className="text-right">Company expenses</Th>
            <Th className="text-right">Profit</Th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <Tr key={r.key}>
              <Td className="font-semibold text-white max-md:pb-2">{monthLabel(r.key, true)}</Td>
              <Td label="Revenue" className="md:text-right tabular-nums text-white/85">{formatNaira(r.revenue)}</Td>
              <Td label="Trip expenses" className="md:text-right tabular-nums text-white/70">{formatNaira(r.trip)}</Td>
              <Td label="Company expenses" className="md:text-right tabular-nums text-white/70">{formatNaira(r.company)}</Td>
              <Td label="Profit" className={`md:text-right font-bold tabular-nums ${r.profit >= 0 ? 'text-success' : 'text-error'}`}>
                {formatNaira(r.profit)}
              </Td>
            </Tr>
          ))}
        </tbody>
      </TableCard>

      <div className="mt-3">
        <h2 className="text-[18px] font-bold text-white">What each job made</h2>
        <p className="text-[13px] text-white/55 mt-1">Charged to the client, less the trip expenses recorded against the job.</p>
      </div>
      <TableCard ref={pager.listRef} minWidth={760} fill={false}>
        <thead>
          <tr>
            <Th>Job</Th>
            <Th>Driver</Th>
            <Th>Status</Th>
            <Th className="text-right">Charged</Th>
            <Th className="text-right">Trip expenses</Th>
            <Th className="text-right">Profit</Th>
          </tr>
        </thead>
        <tbody>
          {jobRows.length === 0 ? (
            <EmptyRow colSpan={6}>No jobs booked in the last {months} months.</EmptyRow>
          ) : (
            pager.pageItems.map(({ job, cost, profit }) => (
              <Tr key={job.id} onClick={() => setSelectedJobId(job.id)}>
                <Td className="max-md:pb-2">
                  <div className="font-semibold text-white">{vehicleName(job)}</div>
                  <div className="text-[12px] text-white/45 tabular-nums">#{shortRef(job.id)} · {job.createdAt}</div>
                </Td>
                <Td label="Driver" className={job.driverId ? 'text-white/85' : 'text-white/40'}>{job.driverName}</Td>
                <Td label="Status"><StatusBadge status={job.status} compact /></Td>
                <Td label="Charged" className="md:text-right tabular-nums text-white/85">{formatNaira(job.totalAmount)}</Td>
                <Td label="Trip expenses" className={`md:text-right tabular-nums ${cost ? 'text-white/85' : 'text-white/35'}`}>
                  {formatNaira(cost)}
                </Td>
                <Td label="Profit" className={`md:text-right font-bold tabular-nums ${profit >= 0 ? 'text-success' : 'text-error'}`}>
                  {formatNaira(profit)}
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </TableCard>
      <Pagination {...pager} onChange={pager.setPage} noun="jobs" />
    </div>
  );
}

function LegendKey({ color, label }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-[3px]" style={{ background: color }} />
      {label}
    </span>
  );
}

/** A tidy axis: a 1/2/2.5/5 step and the smallest top above the maximum (4–6 gridlines). */
function niceScale(max) {
  if (max <= 0) return { top: 4, step: 1 };
  const rough = max / 5;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough);
  return { top: Math.ceil(max / step) * step, step };
}

/** Grouped columns, revenue beside expenses, one pair per month, with a hover read-out. */
function MonthlyColumns({ rows }) {
  const [ref, { width }] = useElementSize();
  const [hover, setHover] = useState(null);
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 26, left: 52 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const { top, step } = niceScale(Math.max(...rows.map((r) => Math.max(r.revenue, r.expenses))));
  const y = (v) => pad.top + innerH - (v / top) * innerH;
  const band = rows.length ? innerW / rows.length : 0;
  const barW = Math.max(4, Math.min(24, (band - 14) / 2));

  // Square at the baseline, 4px rounded at the data end
  const column = (x, value) => {
    const h = Math.max(0, y(0) - y(value));
    if (h === 0) return null;
    const r = Math.min(4, h, barW / 2);
    const top0 = y(0) - h;
    return `M${x},${y(0)} V${top0 + r} Q${x},${top0} ${x + r},${top0} H${x + barW - r} Q${x + barW},${top0} ${x + barW},${top0 + r} V${y(0)} Z`;
  };

  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const hovered = hover != null ? rows[hover] : null;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Revenue and expenses by month; the table below has the figures">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.07)" strokeWidth={1} />
              <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="rgba(255,255,255,0.45)">
                {compactNaira(t)}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const cx = pad.left + band * i + band / 2;
            return (
              <g key={r.key}>
                {hover === i && <rect x={cx - band / 2 + 2} y={pad.top} width={band - 4} height={innerH} rx={8} fill="rgba(255,255,255,0.04)" />}
                <path d={column(cx - barW - 1, r.revenue)} fill={REVENUE} />
                <path d={column(cx + 1, r.expenses)} fill={EXPENSES} />
                <text x={cx} y={height - 8} textAnchor="middle" fontSize="11" fill="rgba(255,255,255,0.55)">
                  {monthLabel(r.key)}
                </text>
                <rect
                  x={cx - band / 2}
                  y={0}
                  width={band}
                  height={height}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => setHover(hover === i ? null : i)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hovered && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[180px] rounded-[16px] border border-white/10 bg-[rgb(28_28_28/0.96)] px-3.5 py-3 text-[12px] shadow-float"
          style={{
            left: Math.min(Math.max(pad.left + band * hover + band / 2 - 90, 0), Math.max(0, width - 190)),
          }}
        >
          <div className="font-bold text-white mb-1.5">{monthLabel(hovered.key, true)}</div>
          <TipRow color={REVENUE} label="Revenue" value={hovered.revenue} />
          <TipRow color={EXPENSES} label="Expenses" value={hovered.expenses} />
          <div className="mt-1.5 pt-1.5 border-t border-white/8 flex justify-between gap-4">
            <span className="text-white/60">Profit</span>
            <span className={`font-bold tabular-nums ${hovered.profit >= 0 ? 'text-success' : 'text-error'}`}>
              {formatNaira(hovered.profit)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function TipRow({ color, label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 py-0.5">
      <span className="flex items-center gap-1.5 text-white/70">
        <span className="size-2 rounded-[2px]" style={{ background: color }} />
        {label}
      </span>
      <span className="font-semibold text-white tabular-nums">{formatNaira(value)}</span>
    </div>
  );
}
