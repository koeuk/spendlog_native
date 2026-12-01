import { supabase } from '@/backend/lib/supabase';
import type { ActivityChange, ActivityEntry, Paginated } from '@/types/api';

import { paginated } from '../map';

type Row = Record<string, any>;

export interface ActivityFilters {
  /** Everyone's log, with the actor under `user` (admins; RLS decides). */
  scope?: 'all';
  /** Narrow to particular kinds — `savings_entry`, `expense`, … */
  subject?: string[];
  /** One person's log, by id. Implies `scope: 'all'`. */
  user?: string;
  /** `YYYY-MM-DD` covers the whole day; `YYYY-MM-DDTHH:mm` is exact. */
  from?: string;
  to?: string;
  per_page?: number;
}

/** The web app stores changes as `[{field, from, to}]` or `{field: {from, to}}`; read either. */
function changes(raw: unknown): Record<string, ActivityChange> | null {
  if (Array.isArray(raw)) {
    const out: Record<string, ActivityChange> = {};
    for (const item of raw as Row[]) if (item?.field) out[item.field] = { from: item.from ?? null, to: item.to ?? null };
    return Object.keys(out).length ? out : null;
  }
  if (raw && typeof raw === 'object') return raw as Record<string, ActivityChange>;
  return null;
}

export async function listActivity(filters: ActivityFilters, page = 1): Promise<Paginated<ActivityEntry>> {
  const perPage = Math.min(100, filters.per_page ?? 50);
  const { data: auth } = await supabase.auth.getUser();
  let query = supabase
    .from('activity_logs')
    .select('id, user_id, action, subject_type, subject_label, changes, created_at', { count: 'exact' });

  if (filters.user) query = query.eq('user_id', filters.user);
  else if (filters.scope !== 'all') query = query.eq('user_id', auth.user?.id ?? '');
  if (filters.subject?.length) query = query.in('subject_type', filters.subject);
  if (filters.from) query = query.gte('created_at', filters.from.length === 10 ? `${filters.from}T00:00:00` : filters.from);
  if (filters.to) query = query.lte('created_at', filters.to.length === 10 ? `${filters.to}T23:59:59.999` : filters.to);

  const from = (page - 1) * perPage;
  const { data, count, error } = await query.order('created_at', { ascending: false }).range(from, from + perPage - 1);
  if (error) throw error;

  const ids = [...new Set((data ?? []).map((r) => r.user_id).filter(Boolean))];
  const names = new Map<string, string>();
  if (ids.length && (filters.scope === 'all' || filters.user)) {
    const { data: people } = await supabase.from('users').select('id, name, email').in('id', ids);
    for (const p of people ?? []) names.set(p.id, p.name || p.email?.split('@')[0] || 'User');
  }

  return paginated(
    (data ?? []).map((row) => ({
      uuid: row.id,
      action: row.action ?? 'created',
      subject: row.subject_type ?? 'expense',
      label: row.subject_label ?? '',
      changes: changes(row.changes),
      user: filters.scope === 'all' || filters.user ? { uuid: row.user_id, name: names.get(row.user_id) ?? null } : undefined,
      created_at: row.created_at,
    })),
    count ?? 0,
    page,
    perPage,
  );
}
