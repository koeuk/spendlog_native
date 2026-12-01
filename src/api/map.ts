/**
 * Supabase rows → the resource shapes in `@/types/api`.
 *
 * Screens were written against the Laravel resources (string money, `uuid`,
 * `Paginated<T>`). Supabase rows use `id`, numeric money and JSON `{en, km}`
 * text, so every adapter funnels through these helpers and the screens never
 * see the difference.
 */
import { localized } from '@/backend/lib/i18n';
import type { Category, CategoryColor, Expense, Money, Paginated } from '@/types/api';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Any number-ish value as `"12.50"`. Rounds half away from zero at the cent. */
export function money(value: unknown): Money {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0.00';
  return (Math.round(n * 100) / 100).toFixed(2);
}

export function moneyOrNull(value: unknown): Money | null {
  return value === null || value === undefined || value === '' ? null : money(value);
}

/** A `Paginated<T>` whose `links.next` is set while more pages remain. */
export function paginated<T>(data: T[], total: number, page: number, perPage: number): Paginated<T> {
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const from = data.length ? (page - 1) * perPage + 1 : null;
  return {
    data,
    links: { prev: page > 1 ? String(page - 1) : null, next: page < lastPage ? String(page + 1) : null },
    meta: { current_page: page, last_page: lastPage, per_page: perPage, total, from, to: from ? from + data.length - 1 : null },
  };
}

export function text(value: unknown): string {
  return localized(value);
}

function translations(value: unknown): Record<string, string> | undefined {
  if (value && typeof value === 'object') return value as Record<string, string>;
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      return JSON.parse(value) as Record<string, string>;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function mapCategory(row: Row | null | undefined): Category | undefined {
  if (!row) return undefined;
  return {
    uuid: row.id,
    name: text(row.name) || 'Other',
    name_translations: translations(row.name),
    color: (row.color as CategoryColor) ?? null,
    icon: row.icon ?? null,
    expenses_count: typeof row.expenses_count === 'number' ? row.expenses_count : undefined,
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? row.created_at ?? '',
  };
}

export function mapExpense(row: Row): Expense {
  return {
    uuid: row.id ?? row.uuid,
    item: text(row.item),
    item_translations: translations(row.item),
    price: money(row.price),
    spent_on: row.spent_on,
    recurring: Boolean(row.recurring_rule_id ?? row.recurring),
    receipt_url: row.receipt_url ?? null,
    category: row.category && typeof row.category === 'object' ? mapCategory(row.category) : undefined,
    owner: row.owner ? { uuid: row.owner.id, name: row.owner.name } : undefined,
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? row.created_at ?? '',
  };
}

/** `YYYY-MM` → `YYYY-MM-01`, which is how the budget / savings tables key a month. */
export function monthStart(ym: string): string {
  return /^\d{4}-\d{2}$/.test(ym) ? `${ym}-01` : ym;
}

export function ymOf(date: string | null | undefined): string {
  return (date ?? '').slice(0, 7);
}
