import { svc } from '@/backend';
import { formatDate, resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { requireUserId } from '@/backend/lib/authUser';
import { supabase } from '@/backend/lib/supabase';
import { financialStatus } from '@/backend/services/dashboard';
import type { Dashboard, FinancialHealth, Granularity, Ym } from '@/types/api';

import { mapExpense, money } from '../map';
import { mapBudgetSummary } from './budgets';
import { getSavingsSummary } from './savings';

type Row = Record<string, any>;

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

  const [summary, breakdown, todaySummary, recent, incomes, savings, health, lending] = await Promise.all([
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
    // Lending is optional: no table yet or no permission just hides the tile.
    (svc.lendings.summary() as Promise<Row>).catch(() => null),
  ]);
  if (recent.error) throw recent.error;
  if (incomes.error) throw incomes.error;

  const incomeTotal = (incomes.data ?? []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const spent = Number((summary as Row).overall?.spent) || 0;
  const h = health as Row;

  // Balance carries over: what was left unspent in earlier months (from the
  // balance start date, plus any opening balance) rolls into this one. The
  // month's spending is already summed, so it is passed in, not re-read.
  const ledger = (await svc.balance.getPeriodBalance({ period: 'month', at: budgetMonth, userId, preloadedPeriodSpent: spent })) as Row;
  // Net worth is cash on hand now, plus savings, less what is still owed. The
  // badge is judged on that same figure so the two never disagree.
  const netWorth = (Number(ledger.current_balance) || 0) + (Number(h.net_worth) || 0);
  const badge = financialStatus({ netWorth, totalDebt: h.total_debt }) as Pick<FinancialHealth, 'status' | 'status_label' | 'badge_color'>;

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
    balance: money(ledger.closing_balance),
    carryover: money(ledger.carryover),
    savings: {
      month: savings.month,
      planned: savings.planned,
      saved_this_month: savings.saved_this_month,
      percent: savings.percent,
      total_saved: savings.total_saved,
    },
    owed_to_me: lending
      ? { total: money(lending.owed), people_count: Number(lending.people_count) || 0, overdue_count: Number(lending.overdue_count) || 0 }
      : undefined,
    financial_health: {
      net_worth: money(netWorth),
      total_savings: money(h.total_savings),
      total_debt: money(h.total_debt),
      overdue_count: Number(h.overdue_count) || 0,
      status: badge.status,
      status_label: badge.status_label,
      badge_color: badge.badge_color,
    } satisfies FinancialHealth,
  };
}
