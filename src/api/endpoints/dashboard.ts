import { svc } from '@/backend';
import { formatDate, resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { requireUserId } from '@/backend/lib/authUser';
import { supabase } from '@/backend/lib/supabase';
import type { Dashboard, FinancialHealth, Granularity, Ym } from '@/types/api';

import { mapExpense, money } from '../map';
import { mapBudgetSummary } from './budgets';
import { getSavingsSummary } from './savings';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface DashboardParams {
  budget_month?: Ym;
  breakdown_month?: Ym;
  /** week / month / year / all for the category breakdown; month by default. */
  breakdown_period?: Granularity;
}

function currentYm(): Ym {
  return formatDate(new Date()).slice(0, 7);
}

/**
 * The home screen in one call. Recurring rules run first — the dashboard is
 * the app's wake-up fetch, as it was on the Laravel API.
 */
export async function getDashboard(params: DashboardParams = {}): Promise<Dashboard> {
  await svc.recurring.processPendingRules().catch(() => {});
  const userId = await requireUserId();
  const current = currentYm();
  const budgetMonth = params.budget_month || current;
  const breakdownPeriod = params.breakdown_period || 'month';
  const breakdownAnchor =
    breakdownPeriod === 'month' ? params.breakdown_month || current : breakdownPeriod === 'year' ? (params.breakdown_month || current).slice(0, 4) : null;
  const today = formatDate(new Date());
  const month = resolveExpensePeriod('month', budgetMonth);

  const [summary, breakdown, todaySummary, recent, incomes, savings, health] = await Promise.all([
    svc.budgets.forMonth(budgetMonth, userId),
    svc.dashboard.getBreakdown(breakdownPeriod, breakdownAnchor, userId),
    svc.expenseSummary.get(userId, { startDate: today, endDate: today, bucket: 'day' }),
    supabase
      .from('expenses')
      .select('id, item, price, spent_on, receipt_url, recurring_rule_id, created_at, updated_at, category:categories(id, name, color, icon)')
      .eq('user_id', userId)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(8),
    supabase.from('incomes').select('amount').eq('user_id', userId).gte('received_on', month.startDate).lte('received_on', month.endDate),
    getSavingsSummary(budgetMonth),
    svc.dashboard.getFinancialHealth(userId, current),
  ]);
  if (recent.error) throw recent.error;
  if (incomes.error) throw incomes.error;

  const incomeTotal = (incomes.data ?? []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const spent = Number((summary as Row).overall?.spent) || 0;
  const h = health as Row;

  return {
    today: { date: today, total: money((todaySummary as Row).total) },
    current_month: current,
    summary: mapBudgetSummary(summary as Row),
    budget_month: budgetMonth,
    breakdown: ((breakdown as Row).breakdown ?? []).map((b: Row) => ({
      uuid: b.uuid,
      name: b.name,
      color: b.color,
      icon: b.icon ?? null,
      spent: money(b.spent),
      share: Number(b.share) || 0,
    })),
    breakdown_month: (breakdown as Row).breakdown_month ?? params.breakdown_month ?? current,
    breakdown_period: breakdownPeriod,
    recent: (recent.data ?? []).map((row) => mapExpense(row)),
    income: { month: budgetMonth, total: money(incomeTotal) },
    balance: money(incomeTotal - spent),
    savings: {
      month: savings.month,
      planned: savings.planned,
      saved_this_month: savings.saved_this_month,
      percent: savings.percent,
      total_saved: savings.total_saved,
    },
    financial_health: {
      net_worth: money(h.net_worth),
      total_savings: money(h.total_savings),
      total_debt: money(h.total_debt),
      overdue_count: Number(h.overdue_count) || 0,
      status: h.status,
      status_label: h.status_label,
      badge_color: h.badge_color,
    } satisfies FinancialHealth,
  };
}
