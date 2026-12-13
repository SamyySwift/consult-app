import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Paperclip, Plus, Tags } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { ExpenseDialog } from '../components/ExpenseDialog';
import { ExpenseCategoriesDialog } from '../components/ExpenseCategoriesDialog';
import { fetchExpenseCategories, fetchExpenses, fetchFleet } from '../lib/api';
import {
  PERIODS,
  downloadExpensesCsv,
  expenseLink,
  formatDay,
  paymentMethodLabel,
  periodRange,
} from '../lib/expenses';
import { formatNaira, shortRef } from '../lib/format';
import {
  Alert,
  Badge,
  Button,
  EmptyRow,
  Eyebrow,
  Loading,
  Pagination,
  SearchField,
  SegmentedControl,
  Select,
  StatsStrip,
  SurfaceCard,
  TableCard,
  Td,
  Th,
  Toolbar,
  Tr,
  usePagination,
} from '../components/ui';

const TYPE_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'trip', label: 'Trip' },
  { value: 'company', label: 'Company' },
];

/**
 * One ledger for trip expenses (money for a job: feeding, tolls, lodging) and
 * company expenses (fuel, repairs, salaries). Admins record them by hand.
 */
export function ExpensesView() {
  const { jobs, setSelectedJobId } = useAppContext();
  const [period, setPeriod] = useState('month');
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [fleet, setFleet] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [editing, setEditing] = useState(null); // null, {} for new, or an expense
  const [managingCategories, setManagingCategories] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [list, cats, vehicles] = await Promise.all([
        fetchExpenses(periodRange(period)),
        fetchExpenseCategories(),
        fetchFleet(),
      ]);
      setExpenses(list);
      setCategories(cats);
      setFleet(vehicles);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter(
      (e) =>
        (type === 'all' || e.kind === type) &&
        (!categoryFilter || e.category_id === categoryFilter) &&
        (!q ||
          [
            e.description, e.paid_to, e.category_name, e.driver_name, e.fleet_vehicle_name,
            e.fleet_plate_number, e.booking_id && shortRef(e.booking_id), e.vehicle_make, e.vehicle_model,
          ].some((v) => v && String(v).toLowerCase().includes(q))),
    );
  }, [expenses, search, type, categoryFilter]);

  const pager = usePagination(filtered, {
    pageSize: 20,
    resetKey: `${period}|${search}|${type}|${categoryFilter}`,
  });

  const totals = useMemo(() => {
    const sum = (list) => list.reduce((s, e) => s + Number(e.amount || 0), 0);
    return {
      all: sum(expenses),
      trip: sum(expenses.filter((e) => e.kind === 'trip')),
      company: sum(expenses.filter((e) => e.kind === 'company')),
    };
  }, [expenses]);

  const showNotice = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 3500);
  };

  const onSaved = (saved) => {
    const isNew = !expenses.some((e) => e.id === saved.id);
    setEditing(null);
    showNotice(isNew ? `Recorded ${formatNaira(saved.amount)}.` : 'Expense updated.');
    load();
  };
  const onDeleted = () => {
    setEditing(null);
    showNotice('Expense deleted.');
    load();
  };

  const periodLabel = PERIODS.find((p) => p.value === period)?.label ?? '';

  if (loading) return <Loading label="Loading expenses…" />;

  return (
    <div className="flex flex-col gap-5 px-4 md:px-8 pb-10">
      <Toolbar summary="Trip money given to drivers and what the company spends, in one ledger.">
        <Button icon={Plus} onClick={() => setEditing({})} className="md:order-last">
          Record expense
        </Button>
        {/* Icon-only on phones, so all three fit one row */}
        <Button
          variant="outline"
          icon={Tags}
          onClick={() => setManagingCategories(true)}
          aria-label="Categories"
          className="max-md:w-11 max-md:px-0"
        >
          <span className="max-md:hidden">Categories</span>
        </Button>
        <Button
          variant="outline"
          icon={Download}
          disabled={filtered.length === 0}
          onClick={() => downloadExpensesCsv(filtered, `expenses-${period}.csv`)}
          aria-label="Export CSV"
          className="max-md:w-11 max-md:px-0"
        >
          <span className="max-md:hidden">Export CSV</span>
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
          Couldn't load expenses: {loadError}
        </Alert>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}

      <SegmentedControl
        className="self-start"
        value={period}
        onChange={setPeriod}
        options={PERIODS.map((p) => ({ value: p.value, label: p.label }))}
      />

      <StatsStrip
        items={[
          { label: `Spent · ${periodLabel.toLowerCase()}`, value: formatNaira(totals.all) },
          { label: 'Trip expenses', value: formatNaira(totals.trip), tone: 'text-accent' },
          { label: 'Company expenses', value: formatNaira(totals.company) },
          { label: 'Entries', value: expenses.length },
        ]}
      />

      {expenses.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <CategoryBreakdown expenses={expenses} total={totals.all} />
          <CostliestJobs expenses={expenses} jobs={jobs} onOpenJob={setSelectedJobId} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search notes, drivers, jobs, vehicles…"
          className="flex-1 min-w-[220px] md:max-w-80"
        />
        <SegmentedControl value={type} onChange={setType} options={TYPE_FILTERS} />
        <div className="w-full sm:w-56">
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <TableCard ref={pager.listRef} minWidth={900} fill={false}>
        <thead>
          <tr>
            <Th>Date</Th>
            <Th>Category</Th>
            <Th>Details</Th>
            <Th>For</Th>
            <Th>Driver</Th>
            <Th>Paid with</Th>
            <Th className="text-right">Amount</Th>
          </tr>
        </thead>
        <tbody>
          {filtered.length === 0 ? (
            <EmptyRow colSpan={7}>
              {expenses.length === 0
                ? `No expenses recorded for ${periodLabel.toLowerCase()} yet.`
                : 'No expenses match your search or filters.'}
            </EmptyRow>
          ) : (
            pager.pageItems.map((e) => {
              const link = expenseLink(e);
              return (
                <Tr key={e.id} onClick={() => setEditing(e)}>
                  <Td label="Date" className="text-[12px] text-white/70 whitespace-nowrap">
                    {formatDay(e.spent_on)}
                  </Td>
                  <Td className="max-md:order-first max-md:pb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-white">{e.category_name || 'Uncategorised'}</span>
                      <Badge compact tone={e.kind === 'trip' ? 'live' : 'neutral'}>
                        {e.kind === 'trip' ? 'Trip' : 'Company'}
                      </Badge>
                    </div>
                  </Td>
                  <Td label="Details" className="md:max-w-[240px]">
                    <div className="text-white/85 line-clamp-2">{e.description || '—'}</div>
                    {(e.paid_to || e.receipt_url) && (
                      <div className="flex items-center gap-1.5 md:justify-start max-md:justify-end text-[12px] text-white/45 mt-0.5">
                        {e.paid_to && <span>To {e.paid_to}</span>}
                        {e.receipt_url && <Paperclip size={12} aria-label="Has a receipt" />}
                      </div>
                    )}
                  </Td>
                  <Td label="For">
                    {link ? (
                      <>
                        <div className="font-semibold text-white/85 tabular-nums">{link.label}</div>
                        <div className="text-[12px] text-white/45">{link.detail}</div>
                      </>
                    ) : (
                      <span className="text-white/40">General</span>
                    )}
                  </Td>
                  <Td label="Driver" className={e.driver_name ? 'text-white/85' : 'text-white/40'}>
                    {e.driver_name || '—'}
                  </Td>
                  <Td label="Paid with" className="text-white/70">
                    {paymentMethodLabel(e.payment_method)}
                  </Td>
                  <Td label="Amount" className="md:text-right font-bold text-white tabular-nums whitespace-nowrap">
                    {formatNaira(e.amount)}
                  </Td>
                </Tr>
              );
            })
          )}
        </tbody>
      </TableCard>

      <Pagination {...pager} onChange={pager.setPage} noun="expenses" />

      {editing && (
        <ExpenseDialog
          expense={editing.id ? editing : null}
          categories={categories}
          fleet={fleet}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
          onDeleted={onDeleted}
        />
      )}
      {managingCategories && (
        <ExpenseCategoriesDialog
          categories={categories}
          onChange={setCategories}
          onClose={() => setManagingCategories(false)}
        />
      )}
    </div>
  );
}

/** Spend per category, largest first, as bars on one scale. */
function CategoryBreakdown({ expenses, total }) {
  const rows = useMemo(() => {
    const byCategory = new Map();
    expenses.forEach((e) => {
      const name = e.category_name || 'Uncategorised';
      byCategory.set(name, (byCategory.get(name) || 0) + Number(e.amount || 0));
    });
    const sorted = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);
    // Past six, the rest share one bar
    if (sorted.length <= 6) return sorted;
    const rest = sorted.slice(5).reduce((s, [, v]) => s + v, 0);
    return [...sorted.slice(0, 5), ['Everything else', rest]];
  }, [expenses]);
  const max = rows[0]?.[1] || 1;

  return (
    <SurfaceCard className="p-5 flex flex-col gap-4">
      <Eyebrow>Spend by category</Eyebrow>
      <ul className="flex flex-col gap-3.5">
        {rows.map(([name, value]) => {
          const share = total ? Math.round((value / total) * 100) : 0;
          return (
            <li key={name} title={`${name}: ${formatNaira(value)} (${share}% of spend)`}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="text-white/85 truncate">{name}</span>
                <span className="shrink-0 font-semibold text-white tabular-nums">
                  {formatNaira(value)} <span className="font-normal text-white/45">· {share}%</span>
                </span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-white/6">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${Math.max(2, (value / max) * 100)}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </SurfaceCard>
  );
}

/** Jobs with the most spent on them, against what the client was charged. */
function CostliestJobs({ expenses, jobs, onOpenJob }) {
  const rows = useMemo(() => {
    const byJob = new Map();
    expenses.forEach((e) => {
      if (!e.booking_id) return;
      byJob.set(e.booking_id, (byJob.get(e.booking_id) || 0) + Number(e.amount || 0));
    });
    return [...byJob.entries()]
      .map(([id, spent]) => {
        const job = jobs.find((j) => j.id === id);
        const revenue = job && job.status !== 'cancelled' ? job.totalAmount : 0;
        return { id, job, spent, profit: revenue - spent };
      })
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5);
  }, [expenses, jobs]);

  return (
    <SurfaceCard className="p-5 flex flex-col gap-3">
      <Eyebrow>Costliest jobs</Eyebrow>
      {rows.length === 0 ? (
        <p className="text-[13px] text-white/50 py-6 text-center">No trip expenses in this period.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-white/6">
          {rows.map(({ id, job, spent, profit }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => job && onOpenJob(id)}
                disabled={!job}
                className="w-full flex items-center gap-3 py-2.5 text-left cursor-pointer disabled:cursor-default"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-semibold text-white truncate">
                    #{shortRef(id)} {job ? `· ${[job.vehicle.year, job.vehicle.make, job.vehicle.model].join(' ')}` : ''}
                  </div>
                  <div className="text-[12px] text-white/45 truncate">{job?.driverName ?? 'Job not found'}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[13px] font-bold text-white tabular-nums">{formatNaira(spent)}</div>
                  {job && (
                    <div className={`text-[12px] tabular-nums ${profit >= 0 ? 'text-success' : 'text-error'}`}>
                      {profit >= 0 ? 'Margin ' : 'Loss '}
                      {formatNaira(Math.abs(profit))}
                    </div>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SurfaceCard>
  );
}
