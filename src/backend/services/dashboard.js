import { requireUserId } from '@/backend/lib/authUser';
import { formatDate, resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { supabase } from '@/backend/lib/supabase';
import { expenseSummaryService } from './expenseSummary';
import { expensesService } from './expenses';
import { budgetsService } from './budgets';
import { settingsService } from './settings';
import { trendService } from './trend';
import { calendar } from '@/backend/lib/calendar';
import { localized } from '@/backend/lib/i18n';

/**
 * Health badge for a net worth figure. Pass the full net worth the user sees
 * (cash balance + savings − debt) so the badge never contradicts it.
 */
export function financialStatus({ netWorth = 0, totalDebt = 0 } = {}) {
    const worth = Math.round((Number(netWorth) || 0) * 100) / 100;
    const debt = Math.round((Number(totalDebt) || 0) * 100) / 100;
    if (worth === 0 && debt === 0) return { status: 'starting', status_label: 'Building', badge_color: 'blue' };
    if (worth > 0 && debt === 0) return { status: 'debt_free', status_label: 'Debt Free', badge_color: 'emerald' };
    if (worth > 0) return { status: 'healthy', status_label: 'Healthy', badge_color: 'emerald' };
    if (worth === 0) return { status: 'stable', status_label: 'Moderate', badge_color: 'amber' };
    return { status: 'caution', status_label: 'Attention Needed', badge_color: 'rose' };
}

export const dashboardService = {
    formatBreakdown(summary, anchor, period = 'month') {
        return {
            breakdown: (summary?.categories || []).map(category => ({
                uuid: category.id,
                name: localized(category.name) || 'Other',
                color: category.color || 'slate',
                icon: category.icon || null,
                spent: Number(category.total),
                share: Number(summary?.total) > 0 ? Math.round(Number(category.total) / Number(summary.total) * 1000) / 10 : 0,
            })),
            breakdown_month: anchor,
            breakdown_period: period,
        };
    },

    async getBreakdown(periodOrMonth = 'month', anchor = null, userId = null, preloadedSummary = null) {
        userId ||= await requireUserId();
        let granularity = 'month';
        let targetAnchor = anchor;

        if (typeof periodOrMonth === 'object' && periodOrMonth !== null) {
            granularity = periodOrMonth.period || 'month';
            targetAnchor = periodOrMonth.anchor !== undefined ? periodOrMonth.anchor : targetAnchor;
        } else if (typeof periodOrMonth === 'string') {
            if (periodOrMonth === 'month' || periodOrMonth === 'year' || periodOrMonth === 'all' || periodOrMonth === 'week') {
                granularity = periodOrMonth;
            } else if (periodOrMonth.includes('-')) {
                granularity = 'month';
                targetAnchor = periodOrMonth;
            }
        }

        const period = resolveExpensePeriod(granularity, targetAnchor);
        const summary = preloadedSummary || await expenseSummaryService.get(userId, period);
        return this.formatBreakdown(summary, period.anchor, period.granularity);
    },

    async getDashboardData({ budgetMonth, breakdownMonth, breakdownPeriod = 'month', trendGranularity = 'month', trendAnchor = null } = {}) {
        const userId = await requireUserId();

        const now = new Date();
        const currentMonthStr = calendar.currentMonth();
        const bMonthStr = budgetMonth || currentMonthStr;
        const brkPeriod = breakdownPeriod || 'month';
        const brkAnchor = breakdownMonth || (brkPeriod === 'year' ? String(now.getFullYear()) : brkPeriod === 'all' ? 'all' : currentMonthStr);

        const currentExpensePeriod = resolveExpensePeriod('month', currentMonthStr);
        const currentSpendingPromise = expenseSummaryService.get(userId, currentExpensePeriod);

        const isBreakdownCurrentMonth = brkPeriod === 'month' && brkAnchor === currentMonthStr;
        const breakdownPromise = isBreakdownCurrentMonth
            ? currentSpendingPromise.then(summary => this.formatBreakdown(summary, brkAnchor, 'month'))
            : this.getBreakdown(brkPeriod, brkAnchor, userId);

        const isTrendCurrentMonth = trendGranularity === 'month' && (!trendAnchor || trendAnchor === currentMonthStr);
        const trendPromise = isTrendCurrentMonth
            ? currentSpendingPromise.then(summary => trendService.getTrend(userId, trendGranularity, trendAnchor, summary))
            : trendService.getTrend(userId, trendGranularity, trendAnchor);

        const financialHealthPromise = this.getFinancialHealth(userId, currentMonthStr);

        // Run queries in parallel
        const [
            currentSpending,
            currentSummary,
            budgetMonthSummary,
            breakdownRes,
            trendData,
            recentExpenses,
            settings,
            financialHealth,
        ] = await Promise.all([
            currentSpendingPromise,
            budgetsService.forMonth(currentMonthStr, userId),
            bMonthStr === currentMonthStr ? null : budgetsService.forMonth(bMonthStr, userId),
            breakdownPromise,
            trendPromise,
            expensesService.recent(userId, 8),
            settingsService.getAppSettings(),
            financialHealthPromise,
        ]);

        const actualBudgetSummary = bMonthStr === currentMonthStr ? currentSummary : budgetMonthSummary;

        return {
            today: {
                date: formatDate(now),
                total: Number(currentSpending.buckets.find(b => b.key === formatDate(now))?.total || 0),
            },
            current_month: currentMonthStr,
            summary: currentSummary,
            budgets: actualBudgetSummary.categories,
            budget_month: bMonthStr,
            budget_months: calendar.months(),
            budget_years: calendar.years(),
            breakdown: breakdownRes.breakdown,
            breakdown_period: breakdownRes.breakdown_period || brkPeriod,
            breakdown_month: breakdownRes.breakdown_month || brkAnchor,
            breakdown_months: calendar.months(),
            breakdown_years: calendar.years(),
            trend: trendData,
            recent: recentExpenses,
            financial_health: financialHealth,
            guidance: settings?.spending_guidance_enabled ? {
                warning: settings.spending_warning,
                advice: settings.spending_advice,
            } : null,
        };
    },

    async getFinancialHealth(userId, currentMonthStr) {
        userId ||= await requireUserId();
        const { startDate, endDate } = resolveExpensePeriod('month', currentMonthStr || calendar.currentMonth());
        const todayStr = formatDate(new Date());
        const in7Days = new Date();
        in7Days.setDate(in7Days.getDate() + 7);
        const in7DaysStr = formatDate(in7Days);

        const [savingsRes, borrowingsRes, incomesRes] = await Promise.all([
            supabase.from('savings_entries').select('amount').eq('user_id', userId),
            supabase.from('borrowings').select('id, lender, amount, due_on, repayments:borrowing_repayments(amount)').eq('user_id', userId),
            supabase.from('incomes').select('amount').eq('user_id', userId).gte('received_on', startDate).lte('received_on', endDate),
        ]);

        const totalSavings = (savingsRes.data || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

        let totalDebt = 0;
        let overdueCount = 0;
        const upcomingDebts = [];

        (borrowingsRes.data || []).forEach(b => {
            const amount = Number(b.amount || 0);
            const repaid = (b.repayments || []).reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
            const remaining = Math.max(0, amount - repaid);
            if (remaining > 0) {
                totalDebt += remaining;
                if (b.due_on && b.due_on < todayStr) {
                    overdueCount++;
                    upcomingDebts.push({
                        id: b.id,
                        lender: b.lender,
                        remaining,
                        due_on: b.due_on,
                        status: 'overdue',
                    });
                } else if (b.due_on && b.due_on <= in7DaysStr) {
                    upcomingDebts.push({
                        id: b.id,
                        lender: b.lender,
                        remaining,
                        due_on: b.due_on,
                        status: 'upcoming',
                    });
                }
            }
        });

        const monthIncome = (incomesRes.data || []).reduce((sum, inc) => sum + (Number(inc.amount) || 0), 0);
        const netWorth = totalSavings - totalDebt;

        const { status, status_label: statusLabel, badge_color: badgeColor } = financialStatus({ netWorth, totalDebt });

        return {
            net_worth: netWorth,
            total_savings: totalSavings,
            total_debt: totalDebt,
            month_income: monthIncome,
            upcoming_debts: upcomingDebts,
            overdue_count: overdueCount,
            status,
            status_label: statusLabel,
            badge_color: badgeColor,
        };
    },
};
