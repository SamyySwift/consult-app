import { Router, Request, Response } from 'express';
import { pool } from '../db';

/**
 * Expenses, their categories, and the company fleet. Mounted inside the
 * admin router, so every route here already has a signed-in admin.
 *
 * Admins record expenses by hand; there is no request or approval step.
 */
export const expensesRouter = Router();

const EXPENSE_KINDS = ['trip', 'company'];
const PAYMENT_METHODS = ['cash', 'transfer', 'card', 'other'];
const CATEGORY_SCOPES = ['trip', 'company', 'both'];
const FLEET_KINDS = ['carrier', 'truck', 'van', 'car', 'other'];
const FLEET_STATUSES = ['active', 'maintenance', 'retired'];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const oneOf = (value: unknown, allowed: string[]): string | null => {
  const v = text(value);
  return allowed.includes(v) ? v : null;
};
/** A UUID string, or null for anything else (including ''). */
const uuid = (value: unknown): string | null => {
  const v = text(value);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
};
const isoDate = (value: unknown): string | null => {
  const v = text(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
};

const fail = (res: Response, what: string, err: any) => {
  console.error(`Error ${what}:`, err);
  res.status(500).json({ error: `Failed ${what}: ${err.message}` });
};

// =============================================================
// Expenses
// =============================================================

const EXPENSE_SELECT = `
  SELECT
    e.id, e.kind, e.category_id, e.amount::float8 AS amount,
    to_char(e.spent_on, 'YYYY-MM-DD') AS spent_on,
    e.booking_id, e.driver_id, e.fleet_vehicle_id,
    e.description, e.paid_to, e.payment_method, e.receipt_url,
    e.created_at, e.updated_at,
    c.name AS category_name,
    b.booking_reference,
    b.vehicle_year, b.vehicle_make, b.vehicle_model,
    b.pickup_address, b.dropoff_address,
    b.total_amount::float8 AS booking_total,
    NULLIF(TRIM(CONCAT(d.first_name, ' ', d.last_name)), '') AS driver_name,
    f.name AS fleet_vehicle_name, f.plate_number AS fleet_plate_number,
    NULLIF(TRIM(CONCAT(r.first_name, ' ', r.last_name)), '') AS recorded_by_name
  FROM public.expenses e
  LEFT JOIN public.expense_categories c ON c.id = e.category_id
  LEFT JOIN public.bookings b ON b.id = e.booking_id
  LEFT JOIN public.users d ON d.id = e.driver_id
  LEFT JOIN public.fleet_vehicles f ON f.id = e.fleet_vehicle_id
  LEFT JOIN public.users r ON r.id = e.recorded_by
`;

// GET /api/admin/expenses?from=YYYY-MM-DD&to=YYYY-MM-DD&booking_id=&driver_id=&fleet_vehicle_id=
expensesRouter.get('/expenses', async (req: Request, res: Response): Promise<void> => {
  const where = ['e.deleted_at IS NULL'];
  const values: any[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    where.push(sql.replace('?', `$${values.length}`));
  };

  const from = isoDate(req.query.from);
  const to = isoDate(req.query.to);
  if (from) add('e.spent_on >= ?', from);
  if (to) add('e.spent_on <= ?', to);
  const bookingId = uuid(req.query.booking_id);
  if (bookingId) add('e.booking_id = ?', bookingId);
  const driverId = uuid(req.query.driver_id);
  if (driverId) add('e.driver_id = ?', driverId);
  const fleetId = uuid(req.query.fleet_vehicle_id);
  if (fleetId) add('e.fleet_vehicle_id = ?', fleetId);

  try {
    const result = await pool.query(
      `${EXPENSE_SELECT} WHERE ${where.join(' AND ')} ORDER BY e.spent_on DESC, e.created_at DESC`,
      values
    );
    res.json(result.rows);
  } catch (err: any) {
    fail(res, 'fetching expenses', err);
  }
});

// GET /api/admin/expenses/by-driver - trip money each driver has received, all time
expensesRouter.get('/expenses/by-driver', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`
      SELECT driver_id, SUM(amount)::float8 AS trip_total, COUNT(*)::int AS count
      FROM public.expenses
      WHERE deleted_at IS NULL AND kind = 'trip' AND driver_id IS NOT NULL
      GROUP BY driver_id
    `);
    res.json(result.rows);
  } catch (err: any) {
    fail(res, 'totalling driver expenses', err);
  }
});

/**
 * Reads and checks an expense from a request body. `partial` allows missing
 * fields (an edit); the result holds only the fields that were sent.
 */
function readExpense(body: any, partial: boolean) {
  const out: Record<string, any> = {};
  const has = (key: string) => body && key in body;

  if (!partial || has('kind')) {
    const kind = oneOf(body?.kind, EXPENSE_KINDS);
    if (!kind) return { error: 'Choose whether this is a trip or a company expense' };
    out.kind = kind;
  }
  if (!partial || has('amount')) {
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return { error: 'Enter an amount above zero' };
    out.amount = Math.round(amount * 100) / 100;
  }
  if (!partial || has('spent_on')) {
    const spentOn = isoDate(body?.spent_on);
    if (!spentOn) return { error: 'Enter the date the money was spent' };
    out.spent_on = spentOn;
  }
  if (!partial || has('category_id')) out.category_id = uuid(body?.category_id);
  if (!partial || has('booking_id')) out.booking_id = uuid(body?.booking_id);
  if (!partial || has('driver_id')) out.driver_id = uuid(body?.driver_id);
  if (!partial || has('fleet_vehicle_id')) out.fleet_vehicle_id = uuid(body?.fleet_vehicle_id);
  if (!partial || has('payment_method')) out.payment_method = oneOf(body?.payment_method, PAYMENT_METHODS) ?? 'cash';
  for (const key of ['description', 'paid_to']) {
    if (!partial || has(key)) out[key] = text(body?.[key]).slice(0, 1000);
  }
  if (!partial || has('receipt_url')) out.receipt_url = text(body?.receipt_url) || null;

  return { fields: out };
}

/** The rule that spans fields: a trip expense must name its job. */
function checkTripHasJob(kind: string | undefined, bookingId: string | null | undefined) {
  return kind === 'trip' && !bookingId ? 'Pick the job this trip expense was for' : null;
}

// POST /api/admin/expenses
expensesRouter.post('/expenses', async (req: Request, res: Response): Promise<void> => {
  const { fields, error } = readExpense(req.body, false);
  const problem = error ?? checkTripHasJob(fields?.kind, fields?.booking_id);
  if (problem || !fields) {
    res.status(400).json({ error: problem });
    return;
  }

  try {
    // A trip expense with no driver named goes to the job's driver
    if (fields.kind === 'trip' && !fields.driver_id && fields.booking_id) {
      const job = await pool.query('SELECT driver_id FROM public.bookings WHERE id = $1', [fields.booking_id]);
      if (job.rows.length === 0) {
        res.status(400).json({ error: 'That job no longer exists' });
        return;
      }
      fields.driver_id = job.rows[0].driver_id;
    }

    const inserted = await pool.query(
      `INSERT INTO public.expenses
        (kind, category_id, amount, spent_on, booking_id, driver_id, fleet_vehicle_id,
         description, paid_to, payment_method, receipt_url, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        fields.kind, fields.category_id, fields.amount, fields.spent_on, fields.booking_id,
        fields.driver_id, fields.fleet_vehicle_id, fields.description, fields.paid_to,
        fields.payment_method, fields.receipt_url, req.admin?.id ?? null,
      ]
    );
    const row = await pool.query(`${EXPENSE_SELECT} WHERE e.id = $1`, [inserted.rows[0].id]);
    res.status(201).json(row.rows[0]);
  } catch (err: any) {
    fail(res, 'recording the expense', err);
  }
});

// PUT /api/admin/expenses/:id
expensesRouter.put('/expenses/:id', async (req: Request, res: Response): Promise<void> => {
  const id = uuid(req.params.id);
  const { fields, error } = readExpense(req.body, true);
  if (!id || error || !fields) {
    res.status(400).json({ error: error ?? 'Unknown expense' });
    return;
  }

  try {
    const current = await pool.query(
      'SELECT kind, booking_id FROM public.expenses WHERE id = $1 AND deleted_at IS NULL',
      [id]
    );
    if (current.rows.length === 0) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    const kind = fields.kind ?? current.rows[0].kind;
    const bookingId = 'booking_id' in fields ? fields.booking_id : current.rows[0].booking_id;
    const problem = checkTripHasJob(kind, bookingId);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }

    const sets: string[] = [];
    const values: any[] = [];
    for (const [key, value] of Object.entries(fields)) {
      values.push(value);
      sets.push(`${key} = $${values.length}`);
    }
    if (sets.length === 0) {
      res.status(400).json({ error: 'Nothing to update' });
      return;
    }
    values.push(id);
    await pool.query(
      `UPDATE public.expenses SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`,
      values
    );
    const row = await pool.query(`${EXPENSE_SELECT} WHERE e.id = $1`, [id]);
    res.json(row.rows[0]);
  } catch (err: any) {
    fail(res, 'updating the expense', err);
  }
});

// DELETE /api/admin/expenses/:id - hides it from every list; the row stays
expensesRouter.delete('/expenses/:id', async (req: Request, res: Response): Promise<void> => {
  const id = uuid(req.params.id);
  if (!id) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  try {
    const result = await pool.query(
      'UPDATE public.expenses SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
      [id]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    res.json({ ok: true });
  } catch (err: any) {
    fail(res, 'deleting the expense', err);
  }
});

// =============================================================
// Expense categories
// =============================================================

const CATEGORY_SELECT = `
  SELECT c.*, COUNT(e.id)::int AS expense_count
  FROM public.expense_categories c
  LEFT JOIN public.expenses e ON e.category_id = c.id AND e.deleted_at IS NULL
`;

expensesRouter.get('/expense-categories', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(`${CATEGORY_SELECT} GROUP BY c.id ORDER BY c.sort_order, c.name`);
    res.json(result.rows);
  } catch (err: any) {
    fail(res, 'fetching expense categories', err);
  }
});

expensesRouter.post('/expense-categories', async (req: Request, res: Response): Promise<void> => {
  const name = text(req.body?.name).slice(0, 80);
  if (!name) {
    res.status(400).json({ error: 'Give the category a name' });
    return;
  }
  try {
    const result = await pool.query(
      `INSERT INTO public.expense_categories (name, applies_to, sort_order)
       VALUES ($1, $2, (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM public.expense_categories))
       RETURNING *, 0 AS expense_count`,
      [name, oneOf(req.body?.applies_to, CATEGORY_SCOPES) ?? 'both']
    );
    res.status(201).json(result.rows[0]);
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: `There is already a category called “${name}”` });
      return;
    }
    fail(res, 'adding the category', err);
  }
});

// Rename, change scope, or switch a category off (it stays on old expenses)
expensesRouter.put('/expense-categories/:id', async (req: Request, res: Response): Promise<void> => {
  const id = uuid(req.params.id);
  const sets: string[] = [];
  const values: any[] = [];
  if (req.body && 'name' in req.body) {
    const name = text(req.body.name).slice(0, 80);
    if (!name) {
      res.status(400).json({ error: 'A category needs a name' });
      return;
    }
    values.push(name);
    sets.push(`name = $${values.length}`);
  }
  const scope = oneOf(req.body?.applies_to, CATEGORY_SCOPES);
  if (scope) {
    values.push(scope);
    sets.push(`applies_to = $${values.length}`);
  }
  if (typeof req.body?.is_active === 'boolean') {
    values.push(req.body.is_active);
    sets.push(`is_active = $${values.length}`);
  }
  if (!id || sets.length === 0) {
    res.status(400).json({ error: 'Nothing to update' });
    return;
  }
  values.push(id);
  try {
    const updated = await pool.query(
      `UPDATE public.expense_categories SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING id`,
      values
    );
    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    const row = await pool.query(`${CATEGORY_SELECT} WHERE c.id = $1 GROUP BY c.id`, [id]);
    res.json(row.rows[0]);
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Another category already has that name' });
      return;
    }
    fail(res, 'updating the category', err);
  }
});

// =============================================================
// Fleet
// =============================================================

const FLEET_SELECT = `
  SELECT f.*,
    NULLIF(TRIM(CONCAT(d.first_name, ' ', d.last_name)), '') AS driver_name,
    COALESCE(s.total, 0)::float8 AS total_spent,
    COALESCE(s.month_total, 0)::float8 AS spent_this_month,
    COALESCE(s.count, 0)::int AS expense_count,
    to_char(s.last_spent_on, 'YYYY-MM-DD') AS last_expense_on
  FROM public.fleet_vehicles f
  LEFT JOIN public.users d ON d.id = f.driver_id
  LEFT JOIN LATERAL (
    SELECT SUM(e.amount) AS total,
           SUM(e.amount) FILTER (WHERE e.spent_on >= date_trunc('month', CURRENT_DATE)) AS month_total,
           COUNT(*) AS count,
           MAX(e.spent_on) AS last_spent_on
    FROM public.expenses e
    WHERE e.fleet_vehicle_id = f.id AND e.deleted_at IS NULL
  ) s ON TRUE
`;

function readFleetVehicle(body: any, partial: boolean) {
  const out: Record<string, any> = {};
  const has = (key: string) => body && key in body;

  if (!partial || has('name')) {
    const name = text(body?.name).slice(0, 120);
    if (!name) return { error: 'Give the vehicle a name, e.g. “Carrier 1”' };
    out.name = name;
  }
  for (const key of ['plate_number', 'make_model', 'notes']) {
    if (!partial || has(key)) out[key] = text(body?.[key]).slice(0, 1000);
  }
  if (!partial || has('kind')) out.kind = oneOf(body?.kind, FLEET_KINDS) ?? 'carrier';
  if (!partial || has('status')) out.status = oneOf(body?.status, FLEET_STATUSES) ?? 'active';
  if (!partial || has('capacity')) {
    const raw = body?.capacity;
    const n = raw === null || raw === undefined || raw === '' ? null : Number(raw);
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 100)) {
      return { error: 'Capacity is the number of cars it carries (0–100)' };
    }
    out.capacity = n;
  }
  if (!partial || has('driver_id')) out.driver_id = uuid(body?.driver_id);
  return { fields: out };
}

expensesRouter.get('/fleet', async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query(
      `${FLEET_SELECT} ORDER BY CASE f.status WHEN 'active' THEN 0 WHEN 'maintenance' THEN 1 ELSE 2 END, f.name`
    );
    res.json(result.rows);
  } catch (err: any) {
    fail(res, 'fetching the fleet', err);
  }
});

expensesRouter.post('/fleet', async (req: Request, res: Response): Promise<void> => {
  const { fields, error } = readFleetVehicle(req.body, false);
  if (error || !fields) {
    res.status(400).json({ error });
    return;
  }
  try {
    const inserted = await pool.query(
      `INSERT INTO public.fleet_vehicles
        (name, plate_number, kind, make_model, capacity, driver_id, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [fields.name, fields.plate_number, fields.kind, fields.make_model, fields.capacity,
       fields.driver_id, fields.status, fields.notes]
    );
    const row = await pool.query(`${FLEET_SELECT} WHERE f.id = $1`, [inserted.rows[0].id]);
    res.status(201).json(row.rows[0]);
  } catch (err: any) {
    fail(res, 'adding the vehicle', err);
  }
});

expensesRouter.put('/fleet/:id', async (req: Request, res: Response): Promise<void> => {
  const id = uuid(req.params.id);
  const { fields, error } = readFleetVehicle(req.body, true);
  if (!id || error || !fields || Object.keys(fields).length === 0) {
    res.status(400).json({ error: error ?? 'Nothing to update' });
    return;
  }
  const sets: string[] = [];
  const values: any[] = [];
  for (const [key, value] of Object.entries(fields)) {
    values.push(value);
    sets.push(`${key} = $${values.length}`);
  }
  values.push(id);
  try {
    const updated = await pool.query(
      `UPDATE public.fleet_vehicles SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $${values.length} RETURNING id`,
      values
    );
    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }
    const row = await pool.query(`${FLEET_SELECT} WHERE f.id = $1`, [id]);
    res.json(row.rows[0]);
  } catch (err: any) {
    fail(res, 'updating the vehicle', err);
  }
});
