import { supabase } from '@/backend/lib/supabase';
import { paginationParams, paginationMeta } from '@/backend/lib/pagination';
import { localized } from '@/backend/lib/i18n';

function timeAgo(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const seconds = Math.floor((now - date) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
}

export const activityService = {
    async list({ page = 1, perPage = 25, scope = 'mine' } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        const params = paginationParams(page, perPage);

        if (!user) {
            return {
                entries: [],
                pagination: paginationMeta(0, params, '/settings/activity', scope === 'all' ? { scope: 'all' } : {}, 0),
            };
        }

        // Query activity_logs without foreign key join (user_id references auth.users, not public.users)
        let query = supabase
            .from('activity_logs')
            .select('id, user_id, action, subject_type, subject_id, subject_label, changes, created_at', { count: 'exact' });

        if (scope !== 'all') {
            query = query.eq('user_id', user.id);
        }

        query = query.order('created_at', { ascending: false }).range(params.from, params.to);

        let { data, count, error } = await query;

        // If table has 0 rows, seed from existing history if available
        if ((!data || data.length === 0) && (!count || count === 0)) {
            await this.seedFromHistory(user.id);
            let retryQuery = supabase
                .from('activity_logs')
                .select('id, user_id, action, subject_type, subject_id, subject_label, changes, created_at', { count: 'exact' });

            if (scope !== 'all') {
                retryQuery = retryQuery.eq('user_id', user.id);
            }

            const retry = await retryQuery
                .order('created_at', { ascending: false })
                .range(params.from, params.to);

            if (retry.data && retry.data.length > 0) {
                data = retry.data;
                count = retry.count;
            }
        }

        if (error) {
            console.error('Error fetching activity logs:', error);
        }

        const rawList = data || [];

        // Fetch user display names separately to avoid schema cache relationship issues
        const userIds = [...new Set(rawList.map((r) => r.user_id).filter(Boolean))];
        const userMap = new Map();
        if (userIds.length > 0) {
            try {
                const { data: usersData } = await supabase
                    .from('users')
                    .select('id, name, email')
                    .in('id', userIds);
                (usersData || []).forEach((u) => {
                    userMap.set(u.id, u.name || u.email?.split('@')[0] || 'User');
                });
            } catch (err) {
                console.warn('Could not fetch users for activity logs:', err);
            }
        }
        const currentUserName = user.user_metadata?.name || user.email?.split('@')[0] || 'User';

        const entries = rawList.map((row) => ({
            uuid: row.id,
            id: row.id,
            action: row.action || 'created',
            subject: row.subject_type || 'expense',
            label: row.subject_label || '',
            user: userMap.get(row.user_id) || (row.user_id === user.id ? currentUserName : 'User'),
            when: row.created_at,
            when_human: timeAgo(row.created_at),
            changes: Array.isArray(row.changes)
                ? row.changes
                : (row.changes && typeof row.changes === 'object'
                    ? Object.entries(row.changes).map(([field, val]) => ({
                        field,
                        from: val?.from ?? null,
                        to: val?.to ?? null,
                    }))
                    : []),
        }));

        const pagination = paginationMeta(
            count || 0,
            params,
            '/settings/activity',
            scope === 'all' ? { scope: 'all' } : {},
            entries.length
        );

        return { entries, pagination };
    },

    async seedFromHistory(userId) {
        try {
            const [expRes, catRes, budRes, incRes, borRes] = await Promise.all([
                supabase.from('expenses').select('id, item, price, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(10),
                supabase.from('categories').select('id, name, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(5),
                supabase.from('budgets').select('id, amount, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(5),
                supabase.from('incomes').select('id, source, amount, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(5),
                supabase.from('borrowings').select('id, lender, amount, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(5),
            ]);

            const seeds = [];

            if (expRes.data) {
                for (const exp of expRes.data) {
                    seeds.push({
                        user_id: userId,
                        action: 'created',
                        subject_type: 'expense',
                        subject_id: String(exp.id),
                        subject_label: localized(exp.item) || `Expense $${exp.price}`,
                        changes: [],
                        created_at: exp.created_at,
                    });
                }
            }

            if (catRes.data) {
                for (const cat of catRes.data) {
                    seeds.push({
                        user_id: userId,
                        action: 'created',
                        subject_type: 'category',
                        subject_id: String(cat.id),
                        subject_label: localized(cat.name) || 'Category',
                        changes: [],
                        created_at: cat.created_at,
                    });
                }
            }

            if (budRes.data) {
                for (const b of budRes.data) {
                    seeds.push({
                        user_id: userId,
                        action: 'created',
                        subject_type: 'budget',
                        subject_id: String(b.id),
                        subject_label: `Budget $${b.amount}`,
                        changes: [],
                        created_at: b.created_at,
                    });
                }
            }

            if (incRes.data) {
                for (const inc of incRes.data) {
                    seeds.push({
                        user_id: userId,
                        action: 'created',
                        subject_type: 'income',
                        subject_id: String(inc.id),
                        subject_label: `${inc.source} ($${inc.amount})`,
                        changes: [],
                        created_at: inc.created_at,
                    });
                }
            }

            if (borRes.data) {
                for (const bor of borRes.data) {
                    seeds.push({
                        user_id: userId,
                        action: 'created',
                        subject_type: 'borrowing',
                        subject_id: String(bor.id),
                        subject_label: `${bor.lender} ($${bor.amount})`,
                        changes: [],
                        created_at: bor.created_at,
                    });
                }
            }

            if (seeds.length > 0) {
                seeds.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
                await supabase.from('activity_logs').insert(seeds);
            }
        } catch (e) {
            console.warn('Could not seed activity logs:', e);
        }
    },

    async log({ action, subject_type, subject_id, subject_label, changes = [], expectedUserId = null }) {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user || (expectedUserId && user.id !== expectedUserId)) return null;

            const payload = {
                user_id: user.id,
                action: String(action || 'created'),
                subject_type: String(subject_type || 'expense'),
                subject_id: subject_id ? String(subject_id) : null,
                subject_label: String(subject_label || subject_type),
                changes: Array.isArray(changes) ? changes : [],
                created_at: new Date().toISOString(),
            };

            const { data, error } = await supabase
                .from('activity_logs')
                .insert(payload);

            if (error) {
                console.error('Failed to log activity:', error);
            }
            return data;
        } catch (e) {
            console.error('Activity logging error:', e);
            return null;
        }
    },
};
