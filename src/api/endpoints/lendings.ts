import { svc } from '@/backend';
import type { Currency, Lending, LendingPerson, LendingSummary, Repayment } from '@/types/api';

import { validationError } from '../client';
import { toUsd } from '../currency';
import { money } from '../map';

type Row = Record<string, any>;

export type LendingStatusFilter = 'open' | 'overdue' | 'due_soon' | 'settled' | 'all';

function mapRepayment(r: Row): Repayment {
  return { uuid: r.id ?? r.uuid, amount: money(r.amount), paid_on: r.paid_on, note: r.note ?? null, created_at: r.created_at ?? '' };
}

function mapLending(l: Row): Lending {
  return {
    uuid: l.id ?? l.uuid,
    borrower: l.borrower,
    amount: money(l.amount),
    repaid: money(l.repaid),
    remaining: money(l.remaining),
    percent_repaid: Number(l.percent) || 0,
    settled: Boolean(l.settled),
    overdue: Boolean(l.overdue),
    due_soon: Boolean(l.due_soon),
    days_diff: l.days_diff ?? null,
    lent_on: l.lent_on,
    due_on: l.due_on ?? null,
    note: l.note ?? null,
    repayments: l.repayments ? (l.repayments as Row[]).map(mapRepayment) : undefined,
  };
}

function mapPerson(p: Row): LendingPerson {
  return {
    key: p.key,
    name: p.name,
    lent: money(p.lent),
    repaid: money(p.repaid),
    owed: money(p.owed),
    percent_repaid: Number(p.percent) || 0,
    settled: Boolean(p.settled),
    overdue: Boolean(p.overdue),
    due_soon: Boolean(p.due_soon),
    next_due_on: p.next_due_on ?? null,
    next_days_diff: p.next_days_diff ?? null,
    loans: ((p.loans ?? []) as Row[]).map(mapLending),
  };
}

function mapSummary(s: Row): LendingSummary {
  return {
    owed: money(s.owed),
    lent: money(s.lent),
    repaid: money(s.repaid),
    overdue_amount: money(s.overdue_amount),
    people_count: Number(s.people_count) || 0,
    open_count: Number(s.open_count) || 0,
    settled_count: Number(s.settled_count) || 0,
    overdue_count: Number(s.overdue_count) || 0,
    due_soon_count: Number(s.due_soon_count) || 0,
  };
}

/** The whole page in one read: totals, and who owes me what, grouped by person. */
export async function getLendingsOverview(status: LendingStatusFilter = 'open'): Promise<{ summary: LendingSummary; people: LendingPerson[] }> {
  const res = (await svc.lendings.getLendingsIndex({ status })) as Row;
  return { summary: mapSummary(res.summary ?? {}), people: ((res.people ?? []) as Row[]).map(mapPerson) };
}

export async function getLendingBorrowers(): Promise<string[]> {
  return (await svc.lendings.borrowers()) as string[];
}

export async function getLending(uuid: string): Promise<Lending> {
  return mapLending((await svc.lendings.getById(uuid)) as Row);
}

export interface LendingPayload {
  borrower: string;
  amount: string;
  currency?: Currency;
  lent_on: string;
  due_on?: string | null;
  note?: string | null;
}

async function shape(payload: LendingPayload): Promise<Row> {
  if (!payload.borrower.trim()) throw validationError('borrower', 'Please enter who you lent the money to.');
  if (payload.due_on && payload.due_on < payload.lent_on) throw validationError('due_on', 'The due date cannot be before the day you lent it.');
  return {
    borrower: payload.borrower.trim(),
    amount: await toUsd(payload.amount, payload.currency),
    lent_on: payload.lent_on,
    due_on: payload.due_on || null,
    note: payload.note?.trim() || null,
  };
}

export async function createLending(payload: LendingPayload): Promise<Lending> {
  const row = (await svc.lendings.create(await shape(payload))) as Row;
  return getLending(row.id);
}

/** The amount may not drop below what is already paid back. */
export async function updateLending(uuid: string, payload: LendingPayload): Promise<Lending> {
  const next = await shape(payload);
  const current = await getLending(uuid);
  if (next.amount + 0.00001 < Number(current.repaid)) {
    throw validationError('amount', `The amount cannot be less than the $${current.repaid} already paid back.`);
  }
  await svc.lendings.update(uuid, next);
  return getLending(uuid);
}

export async function deleteLending(uuid: string): Promise<void> {
  await svc.lendings.delete(uuid);
}

export interface LendingRepaymentPayload {
  amount: string;
  currency?: Currency;
  paid_on: string;
  note?: string | null;
}

/** Capped at what they still owe; the database checks it too. */
export async function addLendingRepayment(lendingUuid: string, payload: LendingRepaymentPayload): Promise<Repayment> {
  const lending = await getLending(lendingUuid);
  const amount = await toUsd(payload.amount, payload.currency);
  if (amount > Number(lending.remaining) + 0.00001) {
    throw validationError('amount', `That is more than they still owe ($${lending.remaining}).`);
  }
  const row = (await svc.lendings.createRepayment(lendingUuid, {
    amount,
    paid_on: payload.paid_on,
    note: payload.note?.trim() || null,
    borrower: lending.borrower,
  })) as Row;
  return mapRepayment(row);
}

export async function deleteLendingRepayment(repaymentUuid: string): Promise<void> {
  await svc.lendings.deleteRepayment(repaymentUuid);
}
