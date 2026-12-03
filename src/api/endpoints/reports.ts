import dayjs from 'dayjs';

import { svc } from '@/backend';
import { requireUserId } from '@/backend/lib/authUser';
import { formatDate, parseDate, resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { useLocaleStore } from '@/store/locale';
import type { Expense, Granularity, Report, ReportBucket } from '@/types/api';

import { money, paginated } from '../map';

type Row = Record<string, any>;

export interface ReportParams {
  period: Granularity;
  /** `YYYY-MM-DD` (week), `YYYY-MM` (month), `YYYY` (year); ignored for `all`. */
  at?: string;
  page?: number;
  per_page?: 20 | 50 | 100 | 150 | 200;
}

function label(period: Granularity, anchor: string): string {
  const locale = useLocaleStore.getState().locale;
  if (period === 'all') return 'All time';
  if (period === 'year') return anchor;
  if (period === 'month') return dayjs(`${anchor}-01`).locale(locale).format('MMMM YYYY');
  const start = dayjs(anchor).locale(locale);
  return `${start.format('D MMM')} – ${start.add(6, 'day').format('D MMM YYYY')}`;
}

/**
 * The period before `anchor`, stepped from its normalised start so a
 * month-end anchor never rolls forward into itself (AUDIT #5).
 */
function previousAnchor(period: Granularity, anchor: string): string | null {
  if (period === 'all') return null;
  if (period === 'year') return String(Number(anchor) - 1);
  if (period === 'month') return dayjs(`${anchor}-01`).subtract(1, 'month').format('YYYY-MM');
  const start = parseDate(anchor);
  if (!start) return null;
  start.setDate(start.getDate() - 7);
  return formatDate(start);
}

export async function getReport(params: ReportParams): Promise<Report> {
  const page = params.page ?? 1;
  const perPage = params.per_page ?? 20;
  const raw = (await svc.reports.getReportData({ period: params.period, at: params.at ?? null, page, perPage: Math.min(perPage, 100) })) as Row;
  const range = resolveExpensePeriod(params.period, params.at ?? null);
  const anchor = String(raw.anchor ?? range.anchor);

  const prevAnchor = previousAnchor(params.period, anchor);
  let previous = 0;
  let changePercent: number | null = null;
  if (prevAnchor) {
    const userId = await requireUserId();
    const prev = (await svc.expenseSummary.get(userId, resolveExpensePeriod(params.period, prevAnchor))) as Row;
    previous = Number(prev.total) || 0;
    const total = Number(raw.stats.total) || 0;
    // Nothing to compare against is null, never 0%.
    changePercent = previous > 0 ? Math.round(((total - previous) / previous) * 1000) / 10 : null;
  }

  const expenses: Expense[] = (raw.expenses.data as Row[]).map((e) => ({
    uuid: e.uuid,
    item: e.item,
    price: money(e.price),
    spent_on: e.spent_on,
    recurring: false,
    category: { uuid: '', name: e.category, color: e.color, icon: e.icon, created_at: '', updated_at: '' },
    created_at: '',
    updated_at: '',
  }));

  return {
    granularity: params.period,
    anchor,
    period_label: label(params.period, anchor),
    options: raw.options ?? [],
    series: {
      label: raw.series?.label ?? '',
      total: money(raw.series?.total),
      buckets: ((raw.series?.buckets ?? []) as Row[]).map(
        (b): ReportBucket => ({ key: b.key, label: b.label, caption: b.caption ?? b.label, value: money(b.value), is_current: !!b.is_current, is_future: !!b.is_future }),
      ),
    },
    breakdown: ((raw.breakdown ?? []) as Row[]).map((b) => ({
      uuid: b.uuid,
      name: b.name,
      color: b.color,
      icon: b.icon ?? null,
      total: money(b.total),
      count: Number(b.count) || 0,
      average: money(b.average),
      share: Number(b.share) || 0,
    })),
    stats: {
      total: money(raw.stats.total),
      count: Number(raw.stats.count) || 0,
      daily_average: money(raw.stats.daily_average),
      previous: money(previous),
      change_percent: changePercent,
      previous_label: prevAnchor ? label(params.period, prevAnchor) : null,
      previous_is_partial: false,
    },
    expenses: paginated(expenses, Number(raw.expenses.meta?.total) || 0, page, perPage),
  };
}

/** Every expense row in the period, for the CSV export. */
export async function reportRows(params: Omit<ReportParams, 'page' | 'per_page'>): Promise<Row[]> {
  return svc.reports.getAllExpensesForPeriod({ period: params.period, at: params.at ?? null });
}

export interface ReportBalance {
  mode: 'month' | 'now';
  startDate: string;
  opening: string;
  carryover: string;
  income: string;
  spent: string;
  repaid: string;
  closing: string;
  net: string;
}

/** The same cash ledger as Home, including repayment outflows. */
export async function getReportBalance(params: Pick<ReportParams, 'period' | 'at'>, spent: string): Promise<ReportBalance> {
  const raw = await svc.balance.getPeriodBalance({
    period: params.period,
    at: params.at ?? null,
    preloadedPeriodSpent: Number(spent),
  }) as Row;
  return {
    mode: raw.mode === 'now' ? 'now' : 'month',
    startDate: String(raw.start_date ?? ''),
    opening: money(raw.opening_balance),
    carryover: money(raw.carryover),
    income: money(raw.period_income),
    spent: money(raw.period_spent),
    repaid: money(raw.period_paid),
    closing: money(raw.closing_balance),
    net: money(Number(raw.period_income) - Number(raw.period_spent)),
  };
}
