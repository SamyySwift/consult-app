import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { createExpenseCategory, updateExpenseCategory } from '../lib/api';
import { CATEGORY_SCOPES } from '../lib/expenses';
import { Alert, Button, Dialog, Input, Select } from './ui';

/**
 * Add, rename and switch off expense categories. A category that's switched
 * off stays on the expenses that used it but isn't offered for new ones.
 */
export function ExpenseCategoriesDialog({ categories, onChange, onClose }) {
  const [newName, setNewName] = useState('');
  const [newScope, setNewScope] = useState('both');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const replace = (saved) => onChange(categories.map((c) => (c.id === saved.id ? saved : c)));

  const save = async (category, changes) => {
    setError('');
    setBusyId(category.id);
    try {
      replace(await updateExpenseCategory(category.id, changes));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setError('');
    setBusyId('new');
    try {
      const saved = await createExpenseCategory({ name, applies_to: newScope });
      onChange([...categories, saved]);
      setNewName('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog
      eyebrow="Expenses"
      title="Categories"
      onClose={onClose}
      width="max-w-[640px]"
      footer={<Button variant="glass" onClick={onClose}>Done</Button>}
    >
      <p className="-mt-2 text-[13px] text-white/55">
        “Trips” categories are offered for trip expenses, “Company” for company expenses, “Both” for either.
      </p>
      {error && <Alert tone="error">{error}</Alert>}

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <div className="flex-1 min-w-[180px]">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New category, e.g. Police checkpoint" />
        </div>
        <div className="w-[130px]">
          <Select value={newScope} onChange={(e) => setNewScope(e.target.value)} aria-label="Used for">
            {CATEGORY_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </Select>
        </div>
        <Button type="submit" icon={Plus} loading={busyId === 'new'} disabled={!newName.trim()}>
          Add
        </Button>
      </form>

      <ul className="flex flex-col divide-y divide-white/6 -mx-1">
        {categories.map((c) => (
          <CategoryRow key={c.id} category={c} busy={busyId === c.id} onSave={(changes) => save(c, changes)} />
        ))}
      </ul>
    </Dialog>
  );
}

function CategoryRow({ category, busy, onSave }) {
  const [name, setName] = useState(category.name);

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed) setName(category.name);
    else if (trimmed !== category.name) onSave({ name: trimmed });
  };

  return (
    <li className={`flex flex-wrap items-center gap-2 px-1 py-2.5 ${category.is_active ? '' : 'opacity-55'}`}>
      <div className="flex-1 min-w-[160px]">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label="Category name"
          className="h-10"
        />
      </div>
      <div className="w-[120px]">
        <Select
          value={category.applies_to}
          onChange={(e) => onSave({ applies_to: e.target.value })}
          aria-label={`${category.name} is used for`}
          className="h-10"
        >
          {CATEGORY_SCOPES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </Select>
      </div>
      <span className="w-[72px] text-right text-[12px] text-white/45 tabular-nums">
        {category.expense_count} used
      </span>
      <Button
        size="sm"
        variant={category.is_active ? 'dangerGhost' : 'outline'}
        loading={busy}
        onClick={() => onSave({ is_active: !category.is_active })}
        className="w-[96px]"
      >
        {category.is_active ? 'Switch off' : 'Switch on'}
      </Button>
    </li>
  );
}
