import { svc } from '@/backend';
import { supabase } from '@/backend/lib/supabase';
import type { Budget, BudgetLine, BudgetSummary, Currency, Ym } from '@/types/api';

import { toUsd } from '../currency';
import { mapCategory, money, moneyOrNull, ymOf } from '../map';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function line(row: Row): BudgetLine {
  return {
    uuid: row.uuid ?? undefined,
    name: row.name ?? undefined,
    color: row.color ?? null,
    icon: row.icon ?? null,
    budget_uuid: row.budget_uuid ?? null,
    spent: money(row.spent),
    budget: moneyOrNull(row.budget),
    remaining: moneyOrNull(row.remaining),
    percent: row.percent ?? null,
    bar_percent: row.bar_percent ?? 0,
    status: row.status ?? 'none',
  };
}

export function mapBudgetSummary(raw: Row): BudgetSummary {
  return { month: ymOf(raw.month) || raw.month, overall: line(raw.overall), categories: (raw.categories ?? []).map(line) };
}

function mapBudget(row: Row): Budget {
  return {
    uuid: row.id,
    amount: money(row.amount),
    month: ymOf(row.month),
    category: row.category ? mapCategory(row.category)! : null,
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? '',
  };
}

export async function listBudgets(month?: Ym): Promise<Budget[]> {
  let query = supabase.from('budgets').select('id, amount, month, created_at, updated_at, category:categories(id, name, color, icon)');
  if (month) query = query.eq('month', `${month}-01`);
  const { data, error } = await query.order('month', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapBudget);
}

export async function getBudgetSummary(month: Ym): Promise<BudgetSummary> {
  return mapBudgetSummary(await svc.budgets.forMonth(month));
}

export interface BudgetPayload {
  /** Omit for the overall budget covering every category. */
  category_uuid?: string;
  month: Ym;
  amount: string;
  currency?: Currency;
}

/** Upserts the `(category, month)` slot. */
export async function setBudget(payload: BudgetPayload): Promise<{ budget: Budget; created: boolean }> {
  const amount = await toUsd(payload.amount, payload.currency);
  const row = await svc.budgets.upsertBudget({ categoryId: payload.category_uuid ?? null, month: payload.month, amount });
  return { budget: mapBudget(row), created: row.created_at === row.updated_at };
}

export async function deleteBudget(uuid: string): Promise<void> {
  await svc.budgets.deleteBudget(uuid);
}

/** Every month's lines in a range, for the CSV export. */
export async function exportBudgetRange(from: Ym, to: Ym, categoryUuid = ''): Promise<(BudgetLine & { month: Ym })[]> {
  const rows = await svc.budgets.exportRange({ startDate: `${from}-01`, endDate: `${to}-01`, categoryId: categoryUuid });
  return (rows as Row[]).map((row) => ({ ...line(row), month: row.month }));
}
