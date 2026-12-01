import { supabase } from '@/backend/lib/supabase';
import { expenseSummaryService } from './expenseSummary';
import { activityService } from './activity';
import { localized } from '@/backend/lib/i18n';
import { paginationParams, paginationMeta } from '@/backend/lib/pagination';

const categoryCache = new Map();
let cacheEpoch = 0;
const CACHE_TTL_MS = 60 * 1000; // 60s cache

async function currentUserId() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data?.session?.user?.id || null;
}

async function requireUserId() {
    const id = await currentUserId();
    if (!id) throw new Error('Not authenticated');
    return id;
}

async function ensureCurrentUser(userId) {
    if (await currentUserId() !== userId) throw new Error('Your account changed. Please try again.');
}

export const categoriesService = {
    async list({ force = false } = {}) {
        const userId = await currentUserId();
        if (!userId) return [];
        const cached = categoryCache.get(userId);
        if (cached && (cached.pending || (!force && cached.expiresAt > Date.now()))) return cached.promise;

        const entry = { pending: true, expiresAt: 0, promise: null };
        entry.promise = (async () => {
            try {
                const { data, error } = await supabase
                    .from('categories')
                    .select('id, name, color, icon, created_at')
                    .eq('user_id', userId)
                    .order('name');
                if (error) throw error;
                entry.expiresAt = Date.now() + CACHE_TTL_MS;
                // A response started under a previous account must not reach
                // the caller after that account has signed out.
                if (await currentUserId() !== userId || categoryCache.get(userId) !== entry) return [];
                return (data || []).map(c => ({
                    ...c,
                    id: c.id,
                    uuid: c.uuid || c.id,
                }));
            } catch (error) {
                if (categoryCache.get(userId) === entry) categoryCache.delete(userId);
                throw error;
            } finally {
                entry.pending = false;
            }
        })();

        categoryCache.set(userId, entry);
        return entry.promise;
    },

    async getExpenseCounts() {
        const userId = await currentUserId();
        if (!userId) return {};
        const { data, error } = await supabase
            .from('categories')
            .select('id, expenses(count)')
            .eq('user_id', userId);
        if (error) return {};
        const counts = {};
        for (const row of data || []) {
            counts[row.id] = Number(row.expenses?.[0]?.count ?? 0);
        }
        return counts;
    },

    invalidateCache({ invalidateSummary = true } = {}) {
        if (invalidateSummary) expenseSummaryService.invalidate();
        categoryCache.clear();
        cacheEpoch++;
    },

    async getById(id) {
        if (!id || id === ':id') return null;
        const userId = await requireUserId();
        const epoch = cacheEpoch;
        const { data, error } = await supabase
            .from('categories')
            .select('id, name, color, icon, created_at')
            .eq('id', id)
            .eq('user_id', userId)
            .single();
        if (error) throw error;
        if (await currentUserId() !== userId || epoch !== cacheEpoch) return null;
        return data ? { ...data, uuid: data.uuid || data.id } : null;
    },

    async getDetails(id, { page = 1, perPage = 25, includeExpenses = true } = {}) {
        const userId = await requireUserId();
        const category = await this.getById(id);
        if (!category) return null;
        if (!includeExpenses) return { category, stats: null, expenses: null };
        const paging = paginationParams(page, perPage);
        const [summary, { data, count, error }] = await Promise.all([
            expenseSummaryService.get(userId, { bucket: 'month' }),
            supabase.from('expenses')
                .select('id, item, price, spent_on', { count: 'exact' })
                .eq('user_id', userId)
                .eq('category_id', id)
                .order('spent_on', { ascending: false })
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .range(paging.from, paging.to),
        ]);
        if (error) throw error;
        await ensureCurrentUser(userId);
        const totals = summary.categories.find(row => row.id === id);
        const total = Number(totals?.total || 0);
        const expenseCount = Number(totals?.count || 0);
        const rows = (data || []).map(row => ({ ...row, item: localized(row.item), price: Number(row.price) }));
        return {
            category,
            stats: { total, count: expenseCount, average: expenseCount ? total / expenseCount : 0 },
            expenses: { data: rows, meta: paginationMeta(count || 0, paging, `/categories/${encodeURIComponent(id)}`, {}, rows.length) },
        };
    },

    async create(category) {
        const userId = await requireUserId();
        const { data, error } = await supabase
            .from('categories')
            .insert({
                user_id: userId,
                name: typeof category.name === 'string' ? { en: category.name } : category.name,
                color: category.color || 'slate',
                icon: category.icon || null,
            })
            .select()
            .single();
        if (error) throw error;
        await ensureCurrentUser(userId);
        this.invalidateCache();
        activityService.log({
            expectedUserId: userId,
            action: 'created',
            subject_type: 'category',
            subject_id: data.id,
            subject_label: localized(data.name) || 'Category',
        }).catch(() => {});
        return data;
    },

    async update(id, updates) {
        const userId = await requireUserId();
        const { data, error } = await supabase
            .from('categories')
            .update({
                name: typeof updates.name === 'string' ? { en: updates.name } : updates.name,
                color: updates.color,
                icon: updates.icon,
                updated_at: new Date().toISOString(),
            })
            .eq('id', id)
            .eq('user_id', userId)
            .select()
            .single();
        if (error) throw error;
        await ensureCurrentUser(userId);
        this.invalidateCache();
        activityService.log({
            expectedUserId: userId,
            action: 'updated',
            subject_type: 'category',
            subject_id: id,
            subject_label: localized(data.name) || 'Category',
        }).catch(() => {});
        return data;
    },

    async delete(id) {
        const userId = await requireUserId();
        // 1. Check if category is used by existing expenses
        const { count, error: countErr } = await supabase
            .from('expenses')
            .select('id', { count: 'exact', head: true })
            .eq('category_id', id)
            .eq('user_id', userId);

        if (!countErr && count > 0) {
            const err = new Error('Category is still in use and cannot be deleted.');
            err.code = '23503';
            err.inUse = true;
            throw err;
        }

        // 2. Delete budgets assigned to this category (budgets_category_id_fkey)
        const { error: budgetErr } = await supabase
            .from('budgets')
            .delete()
            .eq('category_id', id)
            .eq('user_id', userId);
        if (budgetErr) {
            console.warn('Could not clean up category budgets:', budgetErr);
        }

        // 3. Clear category_id on recurring rules if any
        const { error: ruleErr } = await supabase
            .from('recurring_rules')
            .update({ category_id: null })
            .eq('category_id', id)
            .eq('user_id', userId);
        if (ruleErr) {
            console.warn('Could not detach recurring rules:', ruleErr);
        }

        // 4. Delete the category itself
        const { error } = await supabase
            .from('categories')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);

        if (error) {
            if (error.code === '23503') {
                const inUseErr = new Error('Category is still in use and cannot be deleted.');
                inUseErr.code = '23503';
                inUseErr.inUse = true;
                throw inUseErr;
            }
            throw error;
        }

        await ensureCurrentUser(userId);
        this.invalidateCache();
        activityService.log({
            action: 'deleted',
            expectedUserId: userId,
            subject_type: 'category',
            subject_id: id,
            subject_label: 'Category',
        }).catch(() => {});
        return true;
    },
};
