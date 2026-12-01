import { svc } from '@/backend';
import { requireUserId } from '@/backend/lib/authUser';
import { resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { supabase } from '@/backend/lib/supabase';
import type { Currency, Income, IncomeSource, IncomeSummary, Paginated, Ym } from '@/types/api';

import { validationError } from '../client';
import { toUsd } from '../currency';
import { money, paginated } from '../map';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface IncomeFilters {
  source?: string;
  from?: string;
  to?: string;
  /** `received_on`, `amount`, `source`; prefix `-` to reverse. */
  sort?: string;
  per_page?: number;
}

function mapIncome(row: Row): Income {
  return {
    uuid: row.id,
    source: row.source ?? '',
    amount: money(row.amount),
    received_on: row.received_on,
    recurring: Boolean(row.recurring_rule_id),
    note: row.note ?? null,
    borrowing_uuid: row.borrowing_id ?? null,
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? '',
  };
}

export async function listIncomes(filters: IncomeFilters, page = 1): Promise<Paginated<Income>> {
  const userId = await requireUserId();
  const perPage = Math.min(100, filters.per_page ?? 50);
  // `*` so an account whose database predates `borrowing_id` still lists.
  let query = supabase.from('incomes').select('*', { count: 'exact' }).eq('user_id', userId);
  if (filters.source) query = query.eq('source', filters.source);
  if (filters.from) query = query.gte('received_on', filters.from);
  if (filters.to) query = query.lte('received_on', filters.to);
  const sort = filters.sort || '-received_on';
  const column = ['received_on', 'amount', 'source'].includes(sort.replace(/^-/, '')) ? sort.replace(/^-/, '') : 'received_on';
  query = query.order(column, { ascending: !sort.startsWith('-') }).order('created_at', { ascending: false });
  const from = (page - 1) * perPage;
  const { data, count, error } = await query.range(from, from + perPage - 1);
  if (error) throw error;
  return paginated((data ?? []).map(mapIncome), count ?? 0, page, perPage);
}

export async function getIncomeSummary(month: Ym): Promise<IncomeSummary> {
  const userId = await requireUserId();
  const period = resolveExpensePeriod('month', month);
  const { data, error } = await supabase
    .from('incomes')
    .select('source, amount')
    .eq('user_id', userId)
    .gte('received_on', period.startDate)
    .lte('received_on', period.endDate);
  if (error) throw error;
  const bySource = new Map<string, number>();
  let total = 0;
  for (const row of data ?? []) {
    const amount = Number(row.amount) || 0;
    total += amount;
    bySource.set(row.source, (bySource.get(row.source) ?? 0) + amount);
  }
  return {
    month: period.anchor,
    total: money(total),
    count: data?.length ?? 0,
    by_source: [...bySource.entries()].sort((a, b) => b[1] - a[1]).map(([source, sum]) => ({ source, total: money(sum) })),
  };
}

/** The catalogue's names to offer in a picker, busiest first. */
export async function listIncomeSources(): Promise<string[]> {
  return (await listIncomeSourceCatalog()).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)).map((s) => s.name);
}

/** The same names as rows to manage, with what is filed under each. */
export async function listIncomeSourceCatalog(): Promise<IncomeSource[]> {
  const userId = await requireUserId();
  const [sources, incomes] = await Promise.all([
    supabase.from('income_sources').select('*').eq('user_id', userId).order('name'),
    supabase.from('incomes').select('source, amount').eq('user_id', userId),
  ]);
  if (sources.error) throw sources.error;
  const uses = new Map<string, { count: number; total: number }>();
  for (const row of incomes.data ?? []) {
    const entry = uses.get(row.source) ?? { count: 0, total: 0 };
    entry.count += 1;
    entry.total += Number(row.amount) || 0;
    uses.set(row.source, entry);
  }
  return (sources.data ?? []).map((s) => ({
    uuid: s.id,
    name: s.name,
    uses: uses.get(s.name)?.count ?? 0,
    total: money(uses.get(s.name)?.total ?? 0),
    created_at: s.created_at ?? '',
  }));
}

async function sourceById(uuid: string): Promise<IncomeSource> {
  const found = (await listIncomeSourceCatalog()).find((s) => s.uuid === uuid);
  if (!found) throw validationError('name', 'That source no longer exists.');
  return found;
}

export async function createIncomeSource(name: string): Promise<IncomeSource> {
  if (!name.trim()) throw validationError('name', 'Enter a name.');
  const row = await svc.incomes.createSource({ name: name.trim() });
  return sourceById(row.id);
}

/**
 * `rewriteIncomes` carries the income filed under the old name across to the
 * new one; without it only the catalogue changes.
 */
export async function renameIncomeSource(uuid: string, name: string, rewriteIncomes: boolean): Promise<IncomeSource> {
  const next = name.trim();
  if (!next) throw validationError('name', 'Enter a name.');
  if (rewriteIncomes) {
    await svc.incomes.updateSource(uuid, { name: next });
  } else {
    const { error } = await supabase.from('income_sources').update({ name: next, updated_at: new Date().toISOString() }).eq('id', uuid);
    if (error) throw error;
  }
  return sourceById(uuid);
}

/** Stops the name being offered. The income filed under it keeps it. */
export async function deleteIncomeSource(uuid: string): Promise<void> {
  await svc.incomes.deleteSource(uuid);
}

export async function getIncome(uuid: string): Promise<Income> {
  return mapIncome(await svc.incomes.getById(uuid));
}

export interface IncomePayload {
  source: string;
  amount: string;
  currency?: Currency;
  received_on: string;
  note?: string | null;
}

async function shape(payload: IncomePayload): Promise<Row> {
  if (!payload.source.trim()) throw validationError('source', 'Enter where it came from.');
  return {
    source: payload.source.trim(),
    amount: await toUsd(payload.amount, payload.currency),
    received_on: payload.received_on,
    // Full-shape save: an omitted note clears it.
    note: payload.note?.trim() || null,
  };
}

export async function createIncome(payload: IncomePayload): Promise<Income> {
  return mapIncome(await svc.incomes.create(await shape(payload)));
}

export async function updateIncome(uuid: string, payload: IncomePayload): Promise<Income> {
  return mapIncome(await svc.incomes.update(uuid, await shape(payload)));
}

export async function deleteIncome(uuid: string): Promise<void> {
  await svc.incomes.delete(uuid);
}
