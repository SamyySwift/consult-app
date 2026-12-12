import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { fetchExpenseCategories, fetchExpenses, fetchFleet } from '../lib/api';
import { formatDay } from '../lib/expenses';
import { formatNaira } from '../lib/format';
import { ExpenseDialog } from './ExpenseDialog';
import { Button, Eyebrow, SurfaceCard } from './ui';

/**
 * A job's expenses in its drawer: what was spent on the trip, and what the
 * job made once that's taken off the price.
 */
export function JobExpenses({ job }) {
  const [expenses, setExpenses] = useState(null);
  const [error, setError] = useState('');
  // Categories and the fleet only load when the dialog opens
  const [dialog, setDialog] = useState(null); // { expense?, categories, fleet }

  const load = useCallback(async () => {
    setError('');
    try {
      setExpenses(await fetchExpenses({ booking_id: job.dbId }));
    } catch (err) {
      setError(err.message);
    }
  }, [job.dbId]);

  useEffect(() => {
    load();
  }, [load]);

  const open = async (expense = null) => {
    setError('');
    try {
      const [categories, fleet] = await Promise.all([fetchExpenseCategories(), fetchFleet()]);
      setDialog({ expense, categories, fleet });
    } catch (err) {
      setError(err.message);
    }
  };

  const spent = (expenses ?? []).reduce((s, e) => s + Number(e.amount || 0), 0);
  const revenue = job.status === 'cancelled' ? 0 : job.totalAmount;
  const profit = revenue - spent;

  const done = () => {
    setDialog(null);
    load();
  };

  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3 px-1">
        <Eyebrow>Trip expenses</Eyebrow>
        <Button variant="ghost" size="sm" icon={Plus} onClick={() => open()}>
          Add
        </Button>
      </div>

      <SurfaceCard radius="rounded-[20px]" className="overflow-hidden">
        {error ? (
          <p className="px-4 py-3.5 text-[13px] text-error">{error}</p>
        ) : expenses === null ? (
          <p className="px-4 py-3.5 text-[13px] text-white/45">Loading…</p>
        ) : expenses.length === 0 ? (
          <p className="px-4 py-3.5 text-[13px] text-white/50">
            Nothing recorded yet. Add feeding money, tolls or fuel spent on this trip.
          </p>
        ) : (
          <ul className="divide-y divide-white/6">
            {expenses.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => open(e)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer transition-colors hover:bg-white/3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold text-white truncate">
                      {e.category_name || 'Uncategorised'}
                      {e.kind === 'company' && <span className="font-normal text-white/45"> · company</span>}
                    </div>
                    <div className="text-[12px] text-white/45 truncate">
                      {[formatDay(e.spent_on, { year: false }), e.driver_name, e.description].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <span className="text-[13px] font-bold text-white tabular-nums">{formatNaira(e.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid grid-cols-3 border-t border-white/8 bg-white/[0.02] text-center">
          <Figure label="Charged" value={formatNaira(revenue)} />
          <Figure label="Spent" value={formatNaira(spent)} />
          <Figure
            label={profit >= 0 ? 'Profit' : 'Loss'}
            value={formatNaira(Math.abs(profit))}
            className={profit >= 0 ? 'text-success' : 'text-error'}
          />
        </div>
      </SurfaceCard>

      {dialog && (
        <ExpenseDialog
          expense={dialog.expense}
          preset={{ kind: 'trip', booking_id: job.id, driver_id: job.driverId ?? '' }}
          categories={dialog.categories}
          fleet={dialog.fleet}
          onClose={() => setDialog(null)}
          onSaved={done}
          onDeleted={done}
        />
      )}
    </section>
  );
}

function Figure({ label, value, className = 'text-white' }) {
  return (
    <div className="px-2 py-3 min-w-0">
      <div className="text-[11px] text-white/45">{label}</div>
      <div className={`text-[13px] font-bold tabular-nums truncate ${className}`}>{value}</div>
    </div>
  );
}
