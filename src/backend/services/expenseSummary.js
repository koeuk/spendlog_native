import { supabase } from '@/backend/lib/supabase';

const summaries = new Map();
const CACHE_TTL_MS = 30_000;
const MAX_CACHED_PERIODS = 32;

async function fallbackExpenseSummary(userId, { startDate = null, endDate = null, bucket = 'day' }) {
    let query = supabase
        .from('expenses')
        .select(`
            id,
            price,
            spent_on,
            category_id,
            category:categories(id, name, color, icon)
        `)
        .eq('user_id', userId);

    if (startDate) {
        query = query.gte('spent_on', startDate);
    }
    if (endDate) {
        query = query.lte('spent_on', endDate);
    }

    const { data, error } = await query;
    if (error) throw error;

    const list = data || [];
    let total = 0;
    let firstDate = null;
    const catMap = new Map();
    const bucketMap = new Map();

    for (const exp of list) {
        const price = Number(exp.price) || 0;
        total += price;

        if (!firstDate || exp.spent_on < firstDate) {
            firstDate = exp.spent_on;
        }

        const catId = exp.category_id || 'uncategorized';
        if (!catMap.has(catId)) {
            catMap.set(catId, {
                id: exp.category?.id || catId,
                name: exp.category?.name || 'Uncategorized',
                color: exp.category?.color || 'slate',
                icon: exp.category?.icon || null,
                total: 0,
                count: 0,
            });
        }
        const catEntry = catMap.get(catId);
        catEntry.total += price;
        catEntry.count += 1;

        const key = bucket === 'month' ? exp.spent_on.slice(0, 7) : exp.spent_on;
        bucketMap.set(key, (bucketMap.get(key) || 0) + price);
    }

    const categories = Array.from(catMap.values())
        .map(c => ({
            ...c,
            total: Math.round(c.total * 100) / 100,
            average: c.count > 0 ? Math.round((c.total / c.count) * 100) / 100 : 0,
        }))
        .sort((a, b) => b.total - a.total);

    const buckets = Array.from(bucketMap.entries())
        .map(([key, bTotal]) => ({
            key,
            total: Math.round(bTotal * 100) / 100,
        }))
        .sort((a, b) => a.key.localeCompare(b.key));

    return {
        total: Math.round(total * 100) / 100,
        count: list.length,
        first_date: firstDate,
        categories,
        buckets,
    };
}

function isMissingRpcError(error) {
    if (!error) return false;
    const msg = error.message || '';
    return error.code === 'PGRST202' ||
           error.status === 404 ||
           error.statusCode === 404 ||
           msg.includes('Could not find the function') ||
           msg.includes('expense_summary') ||
           msg.includes('404');
}

export const expenseSummaryService = {
    get(userId, { startDate = null, endDate = null, bucket = 'day' }) {
        if (!userId) return Promise.reject(new Error('Not authenticated'));
        const key = JSON.stringify([userId, startDate, endDate, bucket]);
        const cached = summaries.get(key);
        if (cached && cached.expiresAt > Date.now()) return cached.promise;

        const entry = { expiresAt: Infinity, promise: null };
        entry.promise = (async () => {
            let rpcError = null;
            try {
                const { data, error } = await supabase.rpc('expense_summary', {
                    p_start: startDate,
                    p_end: endDate,
                    p_bucket: bucket,
                });
                if (!error && data) {
                    entry.expiresAt = Date.now() + CACHE_TTL_MS;
                    return data;
                }
                rpcError = error;
            } catch (rpcErr) {
                rpcError = rpcErr;
            }

            if (rpcError && !isMissingRpcError(rpcError)) {
                throw rpcError;
            }

            // Fallback when RPC is missing in Supabase schema cache
            const fallbackData = await fallbackExpenseSummary(userId, { startDate, endDate, bucket });
            entry.expiresAt = Date.now() + CACHE_TTL_MS;
            return fallbackData;
        })().catch(error => {
            if (summaries.get(key) === entry) summaries.delete(key);
            throw error;
        });
        if (summaries.size >= MAX_CACHED_PERIODS) summaries.delete(summaries.keys().next().value);
        summaries.set(key, entry);
        return entry.promise;
    },

    invalidate() {
        summaries.clear();
    },
};
