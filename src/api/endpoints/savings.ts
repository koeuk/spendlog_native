import { svc } from '@/backend';
import { supabase } from '@/backend/lib/supabase';
import type { Currency, SavingsEntry, SavingsEntryType, SavingsGoal, SavingsPlan, SavingsSummary, Ym } from '@/types/api';

import { validationError } from '../client';
import { toUsd } from '../currency';
import { money, ymOf } from '../map';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function month(m: Ym): Promise<Row> {
  return svc.savings.forMonth(m, { page: 1, perPage: 100 });
}

export async function getSavingsSummary(m: Ym): Promise<SavingsSummary> {
  const raw = await month(m);
  const s = raw.summary;
  const planned = Number(s.planned) || 0;
  const saved = Math.max(0, Number(s.saved_this_month) || 0);
  const percentRaw = planned > 0 ? Math.round((saved / planned) * 1000) / 10 : 0;
  return {
    month: ymOf(raw.month) || m,
    planned: money(planned),
    saved_this_month: money(saved),
    remaining: money(Math.max(0, planned - saved)),
    percent: Math.min(100, percentRaw),
    percent_raw: percentRaw,
    status: s.status ?? 'ok',
    total_saved: money(s.total_saved),
    entries_count: Number(raw.pagination?.total ?? raw.entries?.length ?? 0),
  };
}

function mapEntry(e: Row): SavingsEntry {
  const raw = Number(e.raw_amount ?? e.amount);
  return {
    uuid: e.id,
    type: (e.type as SavingsEntryType) ?? (raw < 0 ? 'withdraw' : 'deposit'),
    amount: money(Math.abs(raw)),
    source: e.source ?? null,
    saved_on: e.saved_on,
    note: e.note ?? null,
    created_at: e.created_at ?? '',
  };
}

export async function listSavingsEntries(m: Ym): Promise<SavingsEntry[]> {
  return ((await month(m)).entries ?? []).map(mapEntry);
}

export async function getSavingsPlan(m: Ym): Promise<SavingsPlan | null> {
  const plan = (await month(m)).plan;
  return plan ? { uuid: plan.id, month: m, amount: money(plan.amount), created_at: '', updated_at: '' } : null;
}

export interface SavingsPlanPayload {
  month: Ym;
  amount: string;
  currency?: Currency;
}

export async function setSavingsPlan(payload: SavingsPlanPayload): Promise<{ plan: SavingsPlan; created: boolean }> {
  const existing = await getSavingsPlan(payload.month);
  const row = await svc.savings.upsertPlan({ month: payload.month, amount: await toUsd(payload.amount, payload.currency) });
  return {
    plan: { uuid: row.id, month: payload.month, amount: money(row.amount), created_at: row.created_at ?? '', updated_at: row.updated_at ?? '' },
    created: !existing,
  };
}

/** Clears the month's intention only; the entries stay. */
export async function deleteSavingsPlan(uuid: string): Promise<void> {
  await svc.savings.deletePlan(uuid);
}

export interface SavingsEntryPayload {
  type: SavingsEntryType;
  amount: string;
  currency?: Currency;
  /** Deposits only. */
  source?: string | null;
  saved_on: string;
  note?: string | null;
}

async function balanceExcluding(uuid?: string): Promise<number> {
  const { data: auth } = await supabase.auth.getUser();
  let query = supabase.from('savings_entries').select('id, amount').eq('user_id', auth.user?.id ?? '');
  if (uuid) query = query.neq('id', uuid);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
}

async function signed(payload: SavingsEntryPayload, uuid?: string): Promise<Row> {
  const amount = await toUsd(payload.amount, payload.currency);
  if (payload.type === 'withdraw') {
    // Never more out than is held across all months.
    const held = await balanceExcluding(uuid);
    if (amount > held + 0.00001) throw validationError('amount', `You can withdraw at most $${money(Math.max(0, held))}.`);
  }
  return {
    amount: payload.type === 'withdraw' ? -amount : amount,
    source: payload.type === 'deposit' ? payload.source?.trim() || null : null,
    saved_on: payload.saved_on,
    note: payload.note?.trim() || null,
  };
}

export async function createSavingsEntry(payload: SavingsEntryPayload): Promise<SavingsEntry> {
  return mapEntry(await svc.savings.createEntry(await signed(payload)));
}

export async function updateSavingsEntry(uuid: string, payload: SavingsEntryPayload): Promise<SavingsEntry> {
  return mapEntry(await svc.savings.updateEntry(uuid, await signed(payload, uuid)));
}

export async function deleteSavingsEntry(uuid: string): Promise<void> {
  await svc.savings.deleteEntry(uuid);
}

// ── Goals ──────────────────────────────────────────────────────────────

function mapGoal(g: Row): SavingsGoal {
  const target = Number(g.target_amount) || 0;
  const current = Number(g.current_amount) || 0;
  return {
    uuid: g.id,
    name: g.name,
    target_amount: money(target),
    current_amount: money(current),
    percent: target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0,
    target_date: g.target_date ?? null,
    color: g.color ?? 'emerald',
    icon: g.icon ?? 'target',
    created_at: g.created_at ?? '',
  };
}

export async function listSavingsGoals(): Promise<SavingsGoal[]> {
  return ((await svc.savings.listGoals()) as Row[]).map(mapGoal);
}

export interface SavingsGoalPayload {
  name: string;
  target_amount: string;
  currency?: Currency;
  target_date?: string | null;
  color?: string;
  icon?: string;
}

async function goalShape(payload: SavingsGoalPayload): Promise<Row> {
  if (!payload.name.trim()) throw validationError('name', 'Enter a name.');
  return {
    name: payload.name.trim(),
    target_amount: await toUsd(payload.target_amount, payload.currency, 'target_amount'),
    target_date: payload.target_date || null,
    color: payload.color ?? 'emerald',
    icon: payload.icon ?? 'target',
  };
}

export async function createSavingsGoal(payload: SavingsGoalPayload): Promise<SavingsGoal> {
  return mapGoal(await svc.savings.createGoal(await goalShape(payload)));
}

export async function updateSavingsGoal(uuid: string, payload: SavingsGoalPayload): Promise<SavingsGoal> {
  return mapGoal(await svc.savings.updateGoal(uuid, await goalShape(payload)));
}

export async function deleteSavingsGoal(uuid: string): Promise<void> {
  await svc.savings.deleteGoal(uuid);
}

export async function contributeToGoal(uuid: string, amount: string, currency?: Currency): Promise<SavingsGoal> {
  return mapGoal(await svc.savings.contributeToGoal(uuid, await toUsd(amount, currency)));
}
