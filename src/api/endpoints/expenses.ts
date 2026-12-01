import { supabase } from '@/backend/lib/supabase';
import { svc } from '@/backend';

import type { Currency, Expense, Paginated } from '@/types/api';

import { validationError } from '../client';
import { toUsd } from '../currency';
import { mapExpense, paginated } from '../map';

export interface ExpenseFilters {
  item?: string;
  category?: string;
  from?: string;
  to?: string;
  /** `spent_on`, `price`, `item`; prefix `-` to reverse. */
  sort?: string;
  per_page?: number;
  /** Lists everyone's rows (needs `expenses.view_any`) and adds `owner`. */
  scope?: 'all';
  /** Only while viewing everyone. */
  user?: string;
}

const COLUMNS = 'id, item, price, spent_on, receipt_url, recurring_rule_id, created_at, updated_at, user_id, category:categories(id, name, color, icon)';

export async function listExpenses(filters: ExpenseFilters, page = 1): Promise<Paginated<Expense>> {
  const perPage = Math.min(100, filters.per_page ?? 50);
  const { data: auth } = await supabase.auth.getUser();
  let query = supabase.from('expenses').select(COLUMNS, { count: 'exact' });

  if (filters.scope === 'all') {
    if (filters.user) query = query.eq('user_id', filters.user);
  } else if (auth.user) {
    query = query.eq('user_id', auth.user.id);
  }
  if (filters.category) query = query.eq('category_id', filters.category);
  if (filters.from) query = query.gte('spent_on', filters.from);
  if (filters.to) query = query.lte('spent_on', filters.to);
  if (filters.item) {
    const needle = filters.item.replace(/[%,()]/g, ' ');
    query = query.or(`item->>en.ilike.%${needle}%,item->>km.ilike.%${needle}%`);
  }

  const sort = filters.sort || '-spent_on';
  const desc = sort.startsWith('-');
  const column = { spent_on: 'spent_on', price: 'price', item: 'item->>en' }[sort.replace(/^-/, '')] ?? 'spent_on';
  query = query.order(column, { ascending: !desc });
  if (column !== 'spent_on') query = query.order('spent_on', { ascending: false });
  query = query.order('created_at', { ascending: false });

  const fromRow = (page - 1) * perPage;
  const { data, count, error } = await query.range(fromRow, fromRow + perPage - 1);
  if (error) throw error;

  let owners = new Map<string, string>();
  if (filters.scope === 'all') {
    const { data: people } = await supabase.rpc('expense_owners');
    owners = new Map(((people ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  }
  const rows = (data ?? []).map((row) =>
    mapExpense(filters.scope === 'all' ? { ...row, owner: { id: row.user_id, name: owners.get(row.user_id) ?? '' } } : row),
  );
  return paginated(rows, count ?? 0, page, perPage);
}

export async function getExpense(uuid: string): Promise<Expense> {
  return mapExpense(await svc.expenses.getById(uuid));
}

export interface ExpensePayload {
  item: string;
  price: string;
  currency?: Currency;
  category_uuid?: string;
  /** Creates the category if it does not exist; needs `categories.create`. */
  new_category?: string;
  spent_on: string;
  /** Public URL of an uploaded receipt; `null` removes it. */
  receipt_url?: string | null;
}

async function resolveCategory(payload: ExpensePayload): Promise<string> {
  const name = payload.new_category?.trim();
  if (name) {
    const existing = (await svc.categories.list()) as { id: string; name: unknown }[];
    const match = existing.find((c) => {
      const label = typeof c.name === 'object' && c.name ? (c.name as Record<string, string>).en : String(c.name ?? '');
      return label?.trim().toLocaleLowerCase() === name.toLocaleLowerCase();
    });
    if (match) return match.id;
    return (await svc.categories.create({ name })).id as string;
  }
  if (!payload.category_uuid) throw validationError('category_uuid', 'Choose a category.');
  return payload.category_uuid;
}

async function shape(payload: ExpensePayload) {
  const item = payload.item.trim();
  if (!item) throw validationError('item', 'Enter what you spent on.');
  const today = new Date();
  const todayYmd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if (payload.spent_on > todayYmd) throw validationError('spent_on', 'The date cannot be in the future.');
  return {
    item,
    price: await toUsd(payload.price, payload.currency, 'price'),
    category_id: await resolveCategory(payload),
    spent_on: payload.spent_on,
    ...(payload.receipt_url !== undefined ? { receipt_url: payload.receipt_url } : {}),
  };
}

export async function createExpense(payload: ExpensePayload): Promise<Expense> {
  const created = await svc.expenses.create(await shape(payload));
  return getExpense(created.id);
}

export async function updateExpense(uuid: string, payload: ExpensePayload): Promise<Expense> {
  await svc.expenses.update(uuid, await shape(payload));
  return getExpense(uuid);
}

export async function deleteExpense(uuid: string): Promise<void> {
  await svc.expenses.delete(uuid);
}

/** Uploads a picked photo to storage and returns its public URL for `receipt_url`. */
export async function uploadReceipt(file: { uri: string; name?: string; mimeType?: string | null }): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw validationError('receipt', 'Sign in again to attach a receipt.');
  const ext = (file.name?.split('.').pop() || file.mimeType?.split('/').pop() || 'jpg').toLowerCase();
  const path = `${auth.user.id}/receipts/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType: file.mimeType ?? 'image/jpeg', upsert: true });
  if (error) throw error;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

/**
 * AI quick entry through the shared `expense-draft` edge function: a sentence
 * in, form fields out. Nothing is saved; the form is filled for review.
 */
export async function draftExpense(text: string, currency: Currency): Promise<{
  item: string;
  price: string;
  currency: Currency;
  spent_on: string;
  category_uuid: string | null;
}> {
  const { data, error } = await supabase.functions.invoke('expense-draft', {
    body: { text, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, currency },
  });
  if (error || !data?.draft) throw validationError('quick', 'AI could not read this expense.');
  const d = data.draft as { item: string; price: number; currency: Currency; spent_on: string; category_id: string | null };
  return { item: d.item, price: String(d.price), currency: d.currency, spent_on: d.spent_on, category_uuid: d.category_id };
}
