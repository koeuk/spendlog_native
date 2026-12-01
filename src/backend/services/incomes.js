import { fetchAllRows } from '@/backend/lib/fetchAllRows';
import { requireUserId } from '@/backend/lib/authUser';
import { supabase } from '@/backend/lib/supabase';
import { calendar } from '@/backend/lib/calendar';
import { activityService } from './activity';

const incomeFields = 'id, source, amount, received_on, note, created_at';

// Older databases can serve ordinary incomes before the borrowing migration
// is applied. Only retry known schema errors; other failures must reach callers.
async function queryIncomes(buildQuery, includeBorrowing = false) {
    let fields = `${incomeFields}, borrowing_id`;
    if (includeBorrowing) {
        fields += ', borrowing:borrowings(amount, repayments:borrowing_repayments(amount))';
    }
    let result = await buildQuery(fields);
    if (includeBorrowing && result.error?.code === 'PGRST200'
        && /borrowings|borrowing_repayments/.test(result.error.message || '')) {
        result = await buildQuery(`${incomeFields}, borrowing_id`);
    }
    if (result.error?.code === '42703' && /\bborrowing_id\b/.test(result.error.message || '')) {
        result = await buildQuery(incomeFields);
    }
    return result;
}

export const incomesService = {
    async list({ page = 1, perPage = 25, search = '', startDate = null, endDate = null } = {}) {
        const { data, count, error } = await queryIncomes(fields => {
            let query = supabase
                .from('incomes')
                .select(fields, { count: 'exact' });

            if (startDate) {
                query = query.gte('received_on', startDate);
            }

            if (endDate) {
                query = query.lte('received_on', endDate);
            }

            if (search) {
                query = query.ilike('source', `%${search}%`);
            }

            const from = (page - 1) * perPage;
            const to = from + perPage - 1;

            return query
                .order('received_on', { ascending: false })
                .order('created_at', { ascending: false })
                .range(from, to);
        });

        if (error) throw error;

        return {
            data: (data || []).map(inc => ({
                ...inc,
                id: inc.id,
                uuid: inc.uuid || inc.id,
            })),
            total: count || 0,
            page,
            perPage,
            lastPage: Math.ceil((count || 0) / perPage),
        };
    },

    async exportList({ startDate = '', endDate = '', search = '' } = {}) {
        const userId = await requireUserId();
        return fetchAllRows(() => {
            let query = supabase.from('incomes')
                .select('id, source, amount, received_on, note, created_at')
                .eq('user_id', userId);
            if (startDate) query = query.gte('received_on', startDate);
            if (endDate) query = query.lte('received_on', endDate);
            if (search) query = query.ilike('source', `%${search}%`);
            return query.order('received_on', { ascending: false })
                .order('created_at', { ascending: false }).order('id', { ascending: false });
        });
    },

    async getById(id) {
        if (!id || id === ':id') return null;
        const { data, error } = await supabase
            .from('incomes')
            .select('*')
            .eq('id', id)
            .single();
        if (error) throw error;
        return data ? { ...data, uuid: data.uuid || data.id } : null;
    },

    async listSources({ search = '' } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return [];

        let query = supabase
            .from('income_sources')
            .select('*')
            .eq('user_id', user.id);

        if (search) {
            query = query.ilike('name', `%${search.trim()}%`);
        }

        const { data: sources, error } = await query.order('name');
        if (error) throw error;

        // Count incomes per source
        const { data: incomesData } = await supabase
            .from('incomes')
            .select('source')
            .eq('user_id', user.id);

        const countsMap = new Map();
        (incomesData || []).forEach(inc => {
            const s = inc.source || '';
            countsMap.set(s, (countsMap.get(s) || 0) + 1);
        });

        return (sources || []).map(src => ({
            ...src,
            incomes_count: countsMap.get(src.name) || 0,
        }));
    },

    async getSourceById(id) {
        if (!id || id === ':id') return null;
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;

        const { data, error } = await supabase
            .from('income_sources')
            .select('*')
            .eq('id', id)
            .eq('user_id', user.id)
            .single();

        if (error) throw error;
        return data;
    },

    async createSource({ name, color = 'emerald', icon = 'banknote' }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const trimmedName = name.trim();
        const { data, error } = await supabase
            .from('income_sources')
            .insert({
                user_id: user.id,
                name: trimmedName,
                color: color || 'emerald',
                icon: icon || 'banknote',
            })
            .select()
            .single();

        if (error) throw error;

        activityService.log({
            action: 'created',
            subject_type: 'income_source',
            subject_id: data.id,
            subject_label: data.name,
        }).catch(() => {});

        return data;
    },

    async updateSource(id, { name, color = 'emerald', icon = 'banknote' }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const existing = await this.getSourceById(id);
        const oldName = existing?.name;
        const newName = name.trim();

        const { data, error } = await supabase
            .from('income_sources')
            .update({
                name: newName,
                color: color || 'emerald',
                icon: icon || 'banknote',
                updated_at: new Date().toISOString(),
            })
            .eq('id', id)
            .eq('user_id', user.id)
            .select()
            .single();

        if (error) throw error;

        // Cascade name rename to matching incomes
        if (oldName && oldName !== newName) {
            await supabase
                .from('incomes')
                .update({ source: newName })
                .eq('user_id', user.id)
                .eq('source', oldName);
        }

        activityService.log({
            action: 'updated',
            subject_type: 'income_source',
            subject_id: id,
            subject_label: data.name,
        }).catch(() => {});

        return data;
    },

    async deleteSource(id) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const existing = await this.getSourceById(id);

        const { error } = await supabase
            .from('income_sources')
            .delete()
            .eq('id', id)
            .eq('user_id', user.id);

        if (error) throw error;

        activityService.log({
            action: 'deleted',
            subject_type: 'income_source',
            subject_id: id,
            subject_label: existing?.name || 'Income Source',
        }).catch(() => {});

        return true;
    },

    async sources() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return [];

        const { data, error } = await supabase
            .from('income_sources')
            .select('name')
            .eq('user_id', user.id)
            .order('name');

        if (error) throw error;
        return (data || []).map(r => r.name);
    },

    async create(income) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('incomes')
            .insert({
                user_id: user.id,
                source: income.source,
                amount: income.amount,
                received_on: income.received_on,
                note: income.note || null,
            })
            .select()
            .single();

        if (error) throw error;

        // Auto-save income source if not exists
        if (income.source) {
            await supabase
                .from('income_sources')
                .upsert({
                    user_id: user.id,
                    name: income.source,
                }, { onConflict: 'user_id, name' });
        }

        activityService.log({
            action: 'created',
            subject_type: 'income',
            subject_id: data.id,
            subject_label: `${data.source} ($${data.amount})`,
        }).catch(() => {});

        return data;
    },

    async update(id, updates) {
        const { data, error } = await supabase
            .from('incomes')
            .update({
                ...updates,
                updated_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'updated',
            subject_type: 'income',
            subject_id: id,
            subject_label: `${data.source} ($${data.amount})`,
        }).catch(() => {});
        return data;
    },

    async delete(id) {
        const { error } = await supabase
            .from('incomes')
            .delete()
            .eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'income',
            subject_id: id,
            subject_label: 'Income',
        }).catch(() => {});
        return true;
    },

    async getIncomesIndex({
        page = 1,
        perPage = 25,
        search = '',
        month = '',
        year = '',
        date = '',
        startDate = '',
        endDate = '',
    } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.max(1, Number(perPage) || 25);
        const from = (currentPage - 1) * pageSize;
        const to = from + pageSize - 1;

        const { data, count, error } = await queryIncomes(fields => {
            let query = supabase
                .from('incomes')
                .select(fields, { count: 'exact' })
                .eq('user_id', user.id);

            if (date) {
                query = query.eq('received_on', date);
            } else if (startDate && endDate) {
                query = query.gte('received_on', startDate).lte('received_on', endDate);
            } else if (startDate) {
                query = query.gte('received_on', startDate);
            } else if (endDate) {
                query = query.lte('received_on', endDate);
            } else if (month && year) {
                const m = String(month).padStart(2, '0');
                const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
                query = query.gte('received_on', `${year}-${m}-01`).lte('received_on', `${year}-${m}-${daysInMonth}`);
            } else if (year) {
                query = query.gte('received_on', `${year}-01-01`).lte('received_on', `${year}-12-31`);
            }

            if (search) {
                query = query.ilike('source', `%${search}%`);
            }

            return query
                .order('received_on', { ascending: false })
                .order('created_at', { ascending: false })
                .range(from, to);
        }, true);

        if (error) throw error;

        // Group by day
        const dayMap = new Map();
        (data || []).forEach(inc => {
            const dateStr = inc.received_on;
            if (!dayMap.has(dateStr)) {
                dayMap.set(dateStr, {
                    date: dateStr,
                    total: 0,
                    incomes: [],
                });
            }
            const group = dayMap.get(dateStr);
            const amt = Number(inc.amount || 0);
            group.total = Math.round((group.total + amt) * 100) / 100;
            group.incomes.push({
                id: inc.id,
                uuid: inc.id,
                source: inc.source,
                amount: amt,
                received_on: inc.received_on,
                note: inc.note,
                borrowing_id: inc.borrowing_id || null,
                borrowing_remaining: inc.borrowing
                    ? Math.max(0, Math.round((Number(inc.borrowing.amount) - (inc.borrowing.repayments || [])
                        .reduce((sum, repayment) => sum + Number(repayment.amount || 0), 0)) * 100) / 100)
                    : null,
            });
        });

        const totalItems = count || 0;
        const lastPage = Math.ceil(totalItems / pageSize) || 1;

        return {
            days: Array.from(dayMap.values()),
            pagination: {
                total: totalItems,
                per_page: pageSize,
                per_page_options: [25, 50, 100],
                current_page: currentPage,
                last_page: lastPage,
                from: totalItems > 0 ? from + 1 : 0,
                to: Math.min(to + 1, totalItems),
                prev_page_url: currentPage > 1 ? `?page=${currentPage - 1}` : null,
                next_page_url: currentPage < lastPage ? `?page=${currentPage + 1}` : null,
            },
            month: month || '',
            year: year || '',
            date: date || '',
            startDate: startDate || '',
            endDate: endDate || '',
            months: calendar.months(),
            years: calendar.years(),
        };
    },
};
