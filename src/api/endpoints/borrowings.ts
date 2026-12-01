import { svc } from '@/backend';
import { supabase } from '@/backend/lib/supabase';
import type { Borrowing, BorrowingSummary, Currency, LenderOptions, LenderType, LenderTypeOption, Paginated, Repayment } from '@/types/api';

import { validationError } from '../client';
import { toUsd } from '../currency';
import { money, paginated } from '../map';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type BorrowingStatusFilter = 'open' | 'settled' | 'all';

export interface BorrowingFilters {
  lender?: string;
  type?: LenderType;
  status?: BorrowingStatusFilter;
  /** `borrowed_on`, `amount`, `due_on`, `lender`; prefix `-` to reverse. */
  sort?: string;
  per_page?: number;
}

function mapRepayment(r: Row): Repayment {
  return { uuid: r.id, amount: money(r.amount), paid_on: r.paid_on, note: r.note ?? null, created_at: r.created_at ?? '' };
}

function mapBorrowing(b: Row): Borrowing {
  const amount = Number(b.amount) || 0;
  const repaid = Number(b.repaid) || 0;
  const remaining = Math.max(0, amount - repaid);
  const today = new Date().toISOString().slice(0, 10);
  const settled = b.settled ?? remaining <= 0;
  return {
    uuid: b.id,
    lender: b.lender,
    lender_type: b.lender_type,
    lender_type_label: b.lender_type_label,
    amount: money(amount),
    repaid: money(repaid),
    remaining: money(remaining),
    percent_repaid: amount > 0 ? Math.min(100, Math.round((repaid / amount) * 100)) : 0,
    settled,
    overdue: b.overdue ?? (!settled && !!b.due_on && b.due_on < today),
    borrowed_on: b.borrowed_on,
    due_on: b.due_on ?? null,
    note: b.note ?? null,
    repayments: b.repayments ? (b.repayments as Row[]).map(mapRepayment) : undefined,
    repayments_count: b.repayments?.length,
    created_at: b.created_at ?? '',
    updated_at: b.updated_at ?? '',
  };
}

export async function listBorrowings(filters: BorrowingFilters, page = 1): Promise<Paginated<Borrowing>> {
  const perPage = filters.per_page ?? 50;
  let rows = ((await svc.borrowings.list({})) as Row[]).filter((b) =>
    filters.status === 'open' ? !b.settled : filters.status === 'settled' ? b.settled : true,
  );
  if (filters.lender) rows = rows.filter((b) => b.lender === filters.lender);
  if (filters.type) rows = rows.filter((b) => b.lender_type === filters.type);
  const sort = filters.sort || '-borrowed_on';
  const key = sort.replace(/^-/, '');
  const dir = sort.startsWith('-') ? -1 : 1;
  rows.sort((a, b) => {
    const x = key === 'amount' ? Number(a.amount) : String(a[key] ?? '');
    const y = key === 'amount' ? Number(b.amount) : String(b[key] ?? '');
    return x < y ? -dir : x > y ? dir : 0;
  });
  const from = (page - 1) * perPage;
  return paginated(rows.slice(from, from + perPage).map(mapBorrowing), rows.length, page, perPage);
}

export async function getBorrowingSummary(): Promise<BorrowingSummary> {
  const s = (await svc.borrowings.summary()) as Row;
  return {
    outstanding: money(s.outstanding),
    borrowed: money(s.borrowed),
    repaid: money(s.repaid),
    open_count: Number(s.open_count) || 0,
    settled_count: Number(s.settled_count) || 0,
    overdue_count: Number(s.overdue_count) || 0,
    by_lender_type: ((s.by_lender_type ?? []) as Row[]).map((t) => ({
      lender_type: t.lender_type,
      label: t.label ?? t.lender_type,
      outstanding: money(t.outstanding),
      count: Number(t.count) || 0,
    })),
  };
}

export async function listLenderTypes(): Promise<LenderTypeOption[]> {
  return ((await svc.lenderTypes.list()) as Row[]).map((t) => ({
    id: String(t.id),
    value: t.value,
    label: t.label,
    default: Boolean(t.default),
    color: t.color ?? 'slate',
    icon: t.icon ?? null,
  }));
}

export async function getLenderOptions(): Promise<LenderOptions> {
  const [lenders, types] = await Promise.all([svc.borrowings.lenders(), listLenderTypes()]);
  return { lenders: lenders as string[], types };
}

export async function getBorrowing(uuid: string): Promise<Borrowing> {
  const b = (await svc.borrowings.getById(uuid)) as Row;
  const { data } = await supabase.from('borrowings').select('created_at, updated_at').eq('id', uuid).maybeSingle();
  return mapBorrowing({ ...b, ...(data ?? {}) });
}

export interface BorrowingPayload {
  lender: string;
  lender_type: LenderType;
  amount: string;
  currency?: Currency;
  borrowed_on: string;
  due_on?: string | null;
  note?: string | null;
}

async function shape(payload: BorrowingPayload): Promise<Row> {
  if (!payload.lender.trim()) throw validationError('lender', 'Enter who you borrowed from.');
  if (payload.due_on && payload.due_on < payload.borrowed_on) throw validationError('due_on', 'The due date cannot be before the borrowed date.');
  return {
    lender: payload.lender.trim(),
    lender_type: payload.lender_type || 'other',
    amount: await toUsd(payload.amount, payload.currency),
    borrowed_on: payload.borrowed_on,
    due_on: payload.due_on || null,
    note: payload.note?.trim() || null,
  };
}

export async function createBorrowing(payload: BorrowingPayload): Promise<Borrowing> {
  const row = await svc.borrowings.create(await shape(payload));
  return getBorrowing(row.id);
}

/** The amount may not drop below what is already repaid. */
export async function updateBorrowing(uuid: string, payload: BorrowingPayload): Promise<Borrowing> {
  const next = await shape(payload);
  const current = await getBorrowing(uuid);
  if (next.amount + 0.00001 < Number(current.repaid)) {
    throw validationError('amount', `The amount cannot be less than the $${current.repaid} already repaid.`);
  }
  await svc.borrowings.update(uuid, next);
  return getBorrowing(uuid);
}

export async function deleteBorrowing(uuid: string): Promise<void> {
  await svc.borrowings.delete(uuid);
}

export interface RepaymentPayload {
  amount: string;
  currency?: Currency;
  paid_on: string;
  note?: string | null;
}

/** Capped at what is still owed. */
export async function addRepayment(borrowingUuid: string, payload: RepaymentPayload): Promise<Repayment> {
  const borrowing = await getBorrowing(borrowingUuid);
  const amount = await toUsd(payload.amount, payload.currency);
  if (amount > Number(borrowing.remaining) + 0.00001) {
    throw validationError('amount', `You can repay at most $${borrowing.remaining}.`);
  }
  const row = await svc.borrowings.createRepayment(borrowingUuid, {
    amount,
    paid_on: payload.paid_on,
    note: payload.note?.trim() || null,
    lender: borrowing.lender,
  });
  return mapRepayment(row);
}

export async function deleteRepayment(_borrowingUuid: string, repaymentUuid: string): Promise<void> {
  await svc.borrowings.deleteRepayment(repaymentUuid);
}

// ── Lender types ───────────────────────────────────────────────────────

export interface LenderTypePayload {
  name: string;
  color?: string;
  icon?: string | null;
}

export async function createLenderType(payload: LenderTypePayload): Promise<void> {
  if (!payload.name.trim()) throw validationError('name', 'Enter a name.');
  await svc.lenderTypes.create(payload.name.trim(), { color: payload.color ?? 'slate', icon: payload.icon ?? null });
}

/** Renaming a custom type relabels the borrowings filed under it. */
export async function updateLenderType(id: string, payload: LenderTypePayload): Promise<void> {
  if (!payload.name.trim()) throw validationError('name', 'Enter a name.');
  await svc.lenderTypes.update(id, payload.name.trim(), { color: payload.color ?? 'slate', icon: payload.icon ?? null });
}

/** Existing borrowings keep their type and amounts. */
export async function deleteLenderType(id: string): Promise<void> {
  await svc.lenderTypes.delete(id);
}
