import { supabase } from '@/backend/lib/supabase';
import { requireUserId } from '@/backend/lib/authUser';
import { resolveExpensePeriod, resolveMonthRange, elapsedDays } from '@/backend/lib/expensePeriod';
import { paginationParams, paginationMeta } from '@/backend/lib/pagination';
import { trendService } from './trend';
import { expenseSummaryService } from './expenseSummary';
import { calendar } from '@/backend/lib/calendar';
import { localized } from '@/backend/lib/i18n';

export const reportsService = {
    async getReportData({ period = 'month', at = null, page = 1, perPage = 25, fromMonth = null, toMonth = null } = {}) {
        const userId = await requireUserId();
        const range = period === 'range' ? resolveMonthRange(fromMonth, toMonth) : resolveExpensePeriod(period, at);
        const paging = paginationParams(page, perPage);

        let query = supabase.from('expenses')
            .select('id, item, price, spent_on, category:categories(id, name, color, icon)')
            .eq('user_id', userId);
        if (range.startDate) query = query.gte('spent_on', range.startDate);
        if (range.endDate) query = query.lte('spent_on', range.endDate);

        // Changing pages reuses the summary and only downloads the requested rows.
        const [summary, { data, error }] = await Promise.all([
            expenseSummaryService.get(userId, range),
            query.order('spent_on', { ascending: false })
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(paging.from, paging.to),
        ]);
        if (error) throw error;

        const total = Number(summary.total);
        const count = Number(summary.count);
        const days = elapsedDays(range, summary.first_date);
        const breakdown = summary.categories.map(category => ({
            uuid: category.id,
            name: localized(category.name) || 'Uncategorized',
            color: category.color || 'slate',
            icon: category.icon || 'tag',
            total: Number(category.total),
            count: Number(category.count),
            average: Number(category.average),
            share: total > 0 ? Math.round(Number(category.total) / total * 100) : 0,
        }));
        const expenses = (data || []).map(expense => ({
            id: expense.id,
            uuid: expense.id,
            item: localized(expense.item),
            price: Number(expense.price),
            spent_on: expense.spent_on,
            date_label: calendar.formatDay(expense.spent_on),
            category: localized(expense.category?.name) || 'Uncategorized',
            color: expense.category?.color || 'slate',
            icon: expense.category?.icon || 'tag',
        }));

        return {
            ...trendService.fromSummary(range, summary),
            breakdown,
            stats: {
                total,
                count,
                average: count ? total / count : 0,
                daily_average: days ? total / days : 0,
                change_percent: null,
            },
            expenses: {
                data: expenses,
                meta: paginationMeta(count, paging, '/reports', {
                    period: range.granularity,
                    at: range.anchor,
                }, expenses.length),
            },
        };
    },

    async getAllExpensesForPeriod({ period = 'month', at = null, fromMonth = null, toMonth = null } = {}) {
        const userId = await requireUserId();
        const range = period === 'range' ? resolveMonthRange(fromMonth, toMonth) : resolveExpensePeriod(period, at);
        const expenses = [];
        // Keep each request below the API row limit, including for yearly exports.
        const batchSize = 500;
        for (let offset = 0; ; offset += batchSize) {
            let query = supabase.from('expenses')
                .select('id, item, price, spent_on, category:categories(id, name, color, icon)')
                .eq('user_id', userId);
            if (range.startDate) query = query.gte('spent_on', range.startDate);
            if (range.endDate) query = query.lte('spent_on', range.endDate);

            const { data, error } = await query
                .order('spent_on', { ascending: false })
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(offset, offset + batchSize - 1);
            if (error) throw error;
            expenses.push(...(data || []));
            if (!data || data.length < batchSize) break;
        }

        return expenses.map(expense => ({
            id: expense.id,
            uuid: expense.id,
            item: localized(expense.item),
            price: Number(expense.price),
            spent_on: expense.spent_on,
            date_label: calendar.formatDay(expense.spent_on),
            category: localized(expense.category?.name) || 'Uncategorized',
            color: expense.category?.color || 'slate',
            icon: expense.category?.icon || 'tag',
        }));
    },
};
