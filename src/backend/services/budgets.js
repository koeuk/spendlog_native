import { supabase } from '@/backend/lib/supabase';
import { categoriesService } from './categories';
import { localized } from '@/backend/lib/i18n';
import { requireUserId } from '@/backend/lib/authUser';
import { resolveExpensePeriod, resolveMonthRange } from '@/backend/lib/expensePeriod';
import { expenseSummaryService } from './expenseSummary';
import { activityService } from './activity';

const WARNING_AT = 80;

function computeRow(spent, amount, extra = {}) {
    let status = 'none';
    let percent = null;

    if (amount !== null && amount !== undefined) {
        if (amount <= 0) {
            status = spent > 0 ? 'over' : 'ok';
            percent = spent > 0 ? null : 0;
        } else {
            percent = Math.round((spent / amount) * 100);
            if (percent > 100) status = 'over';
            else if (percent >= WARNING_AT) status = 'warning';
            else status = 'ok';
        }
    }

    let barPercent = 0;
    if (percent !== null) {
        barPercent = Math.min(percent, 100);
    } else if (status === 'over') {
        barPercent = 100;
    }

    return {
        ...extra,
        spent: Math.round(spent * 10000) / 10000,
        budget: amount !== null && amount !== undefined ? Number(amount) : null,
        remaining: amount !== null && amount !== undefined ? Math.round((amount - spent) * 10000) / 10000 : null,
        percent,
        bar_percent: barPercent,
        status,
    };
}

export const budgetsService = {
    async forMonth(monthString, userId = null) {
        const period = resolveExpensePeriod('month', monthString);
        userId ||= await requireUserId();

        // Run categories, budgets, and monthly expenses in parallel
        const [
            categories,
            { data: budgetsData, error: bError },
            spending,
        ] = await Promise.all([
            categoriesService.list(),
            supabase
                .from('budgets')
                .select('id, category_id, amount, month')
                .eq('user_id', userId)
                .eq('month', period.startDate),
            expenseSummaryService.get(userId, period),
        ]);

        if (bError) throw bError;

        const budgetMap = new Map();
        let overallBudget = null;
        (budgetsData || []).forEach(b => {
            if (b.category_id) {
                budgetMap.set(b.category_id, b);
            } else {
                overallBudget = b;
            }
        });

        const spendMap = new Map(spending.categories.map(c => [c.id, Number(c.total)]));
        const totalSpent = Number(spending.total);

        const categoryRows = categories.map(cat => {
            const spent = spendMap.get(cat.id) || 0;
            const b = budgetMap.get(cat.id);
            const catName = localized(cat.name);
            return computeRow(spent, b ? Number(b.amount) : null, {
                id: cat.id,
                uuid: cat.id,
                name: catName,
                color: cat.color,
                icon: cat.icon,
                budget_id: b?.id,
                budget_uuid: b?.id,
            });
        });

        const overallRow = computeRow(totalSpent, overallBudget ? Number(overallBudget.amount) : null, {
            budget_id: overallBudget?.id,
            budget_uuid: overallBudget?.id,
        });

        return {
            month: period.anchor,
            overall: overallRow,
            categories: categoryRows,
        };
    },

    async exportRange({ startDate, endDate, categoryId = '' }) {
        const range = resolveMonthRange(startDate?.slice(0, 7), endDate?.slice(0, 7));
        const userId = await requireUserId();
        const rows = [];
        for (let month = range.startDate.slice(0, 7); month <= range.endDate.slice(0, 7);) {
            const summary = await this.forMonth(month, userId);
            if (!categoryId) rows.push({ month, name: 'Overall budget', ...summary.overall });
            rows.push(...summary.categories
                .filter(row => categoryId ? row.id === categoryId : row.spent > 0 || row.budget !== null)
                .map(row => ({ month, ...row })));
            if (month === range.endDate.slice(0, 7)) break;
            const [year, number] = month.split('-').map(Number);
            month = number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
        }
        return rows;
    },

    async upsertBudget({ categoryId = null, month, amount }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const [year, monthNum] = month.split('-').map(Number);
        const startOfMonth = new Date(Date.UTC(year, monthNum - 1, 1)).toISOString().split('T')[0];

        // Check if existing budget exists
        let query = supabase
            .from('budgets')
            .select('id')
            .eq('user_id', user.id)
            .eq('month', startOfMonth);

        if (categoryId) {
            query = query.eq('category_id', categoryId);
        } else {
            query = query.is('category_id', null);
        }

        const { data: existing } = await query.maybeSingle();

        if (existing) {
            const { data, error } = await supabase
                .from('budgets')
                .update({
                    amount,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', existing.id)
                .select()
                .single();
            if (error) throw error;
            activityService.log({
                action: 'updated',
                subject_type: 'budget',
                subject_id: data.id,
                subject_label: `Budget $${amount} for ${month}`,
            }).catch(() => {});
            return data;
        } else {
            const { data, error } = await supabase
                .from('budgets')
                .insert({
                    user_id: user.id,
                    category_id: categoryId || null,
                    month: startOfMonth,
                    amount,
                })
                .select()
                .single();
            if (error) throw error;
            activityService.log({
                action: 'created',
                subject_type: 'budget',
                subject_id: data.id,
                subject_label: `Budget $${amount} for ${month}`,
            }).catch(() => {});
            return data;
        }
    },

    async deleteBudget(id) {
        const { error } = await supabase
            .from('budgets')
            .delete()
            .eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'budget',
            subject_id: id,
            subject_label: 'Budget',
        }).catch(() => {});
        return true;
    },
};
