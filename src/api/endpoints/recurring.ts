import dayjs from 'dayjs';

import { svc } from '@/backend';
import type { Currency, RecurringFrequency, RecurringKind, RecurringRule } from '@/types/api';

import { validationError } from '../client';
import { toUsd } from '../currency';
import { mapCategory, money } from '../map';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function mapRule(r: Row): RecurringRule {
  return {
    uuid: r.id,
    kind: r.kind,
    title: r.title,
    amount: money(r.amount),
    category: r.category ? mapCategory(r.category)! : null,
    frequency: r.frequency,
    starts_on: r.starts_on,
    ends_on: r.ends_on ?? null,
    next_run_on: r.next_run_on ?? null,
    last_run_on: r.last_run_on ?? null,
    active: Boolean(r.active),
    note: r.note ?? null,
    created_at: r.created_at ?? '',
    updated_at: r.updated_at ?? '',
  };
}

export async function listRecurring(kind?: RecurringKind): Promise<RecurringRule[]> {
  const result = await svc.recurring.list({ page: 1, perPage: 200, kind: kind ?? null });
  return (result.data as Row[]).map(mapRule);
}

export async function getRecurring(uuid: string): Promise<RecurringRule> {
  return mapRule(await svc.recurring.getById(uuid));
}

export interface RecurringPayload {
  /** Fixed for the life of the rule. */
  kind: RecurringKind;
  title: string;
  amount: string;
  currency?: Currency;
  /** Required for an expense rule, forbidden for an income one. */
  category_uuid?: string;
  frequency: RecurringFrequency;
  starts_on: string;
  ends_on?: string | null;
  active?: boolean;
  note?: string | null;
}

async function shape(payload: RecurringPayload): Promise<Row> {
  if (!payload.title.trim()) throw validationError('title', 'Enter a title.');
  if (payload.kind === 'expense' && !payload.category_uuid) throw validationError('category_uuid', 'Choose a category.');
  if (dayjs(payload.starts_on).isBefore(dayjs().subtract(1, 'year'), 'day')) {
    throw validationError('starts_on', 'The start date may be at most a year back.');
  }
  if (payload.ends_on && payload.ends_on <= payload.starts_on) throw validationError('ends_on', 'The end date must be after the start date.');
  return {
    kind: payload.kind,
    title: payload.title.trim(),
    amount: await toUsd(payload.amount, payload.currency),
    category_id: payload.kind === 'expense' ? payload.category_uuid : null,
    frequency: payload.frequency,
    starts_on: payload.starts_on,
    ends_on: payload.ends_on || null,
    active: payload.active ?? true,
    note: payload.note?.trim() || null,
  };
}

/** Runs at once when due, so today's row appears immediately. */
export async function createRecurring(payload: RecurringPayload): Promise<RecurringRule> {
  return mapRule(await svc.recurring.create(await shape(payload)));
}

export async function updateRecurring(uuid: string, payload: RecurringPayload): Promise<RecurringRule> {
  const { kind: _kind, ...rest } = await shape(payload);
  const existing = await svc.recurring.getById(uuid);
  // Moving the start re-schedules a rule that has not run yet.
  const updates = !existing.last_run_on && rest.starts_on !== existing.starts_on ? { ...rest, next_run_on: rest.starts_on } : rest;
  const saved = await svc.recurring.update(uuid, updates);
  await svc.recurring.processPendingRules().catch(() => {});
  return mapRule(saved);
}

/** Keeps the rows the rule wrote. */
export async function deleteRecurring(uuid: string): Promise<void> {
  await svc.recurring.delete(uuid);
}
