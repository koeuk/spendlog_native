import { notifyExpense } from '@/services/appNotifications';
import { fetchAllRows } from '@/backend/lib/fetchAllRows';
import { supabase } from '@/backend/lib/supabase';
import { localized } from '@/backend/lib/i18n';
import { expenseSummaryService } from './expenseSummary';
import { formatDate } from '@/backend/lib/expensePeriod';
import { activityService } from './activity';
import { telegramNotificationsService } from './telegramNotifications';

export const expensesService = {
    async list({ page = 1, perPage = 25, search = '', categoryId = null, startDate = null, endDate = null, userId = null } = {}) {
        let query = supabase
            .from('expenses')
            .select(`
                id,
                item,
                price,
                spent_on,
                receipt_url,
                category_id,
                created_at,
                category:categories(id, name, color, icon)
            `, { count: 'exact' });

        if (userId) {
            query = query.eq('user_id', userId);
        }

        if (categoryId) {
            query = query.eq('category_id', categoryId);
        }

        if (startDate) {
            query = query.gte('spent_on', startDate);
        }

        if (endDate) {
            query = query.lte('spent_on', endDate);
        }

        if (search) {
            // Filter by item string in JSON
            query = query.ilike('item->>en', `%${search}%`);
        }

        const from = (page - 1) * perPage;
        const to = from + perPage - 1;

        const { data, count, error } = await query
            .order('spent_on', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to);

        if (error) throw error;

        return {
            data: data || [],
            total: count || 0,
            page,
            perPage,
            lastPage: Math.ceil((count || 0) / perPage),
        };
    },

    async getById(id) {
        const { data, error } = await supabase
            .from('expenses')
            .select('*, category:categories(*)')
            .eq('id', id)
            .single();
        if (error) throw error;
        return data;
    },

    async todayTotal(userId, todayDate) {
        const date = todayDate || formatDate(new Date());
        const summary = await expenseSummaryService.get(userId, { startDate: date, endDate: date, bucket: 'day' });
        return Number(summary.total);
    },

    async recent(userId, limit = 8) {
        const { data, error } = await supabase
            .from('expenses')
            .select(`
                id,
                item,
                price,
                spent_on,
                category:categories(id, name, color, icon)
            `)
            .eq('user_id', userId)
            .order('spent_on', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) throw error;
        return (data || []).map(exp => ({
            id: exp.id,
            uuid: exp.id,
                user_id: exp.user_id,
            item: localized(exp.item),
            price: Number(exp.price),
            spent_on: exp.spent_on,
            category: localized(exp.category?.name),
            color: exp.category?.color,
            icon: exp.category?.icon,
        }));
    },

    async create(expense) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('expenses')
            .insert({
                user_id: user.id,
                category_id: expense.category_id,
                item: typeof expense.item === 'string' ? { en: expense.item } : expense.item,
                price: expense.price,
                spent_on: expense.spent_on,
                receipt_url: expense.receipt_url || null,
            })
            .select()
            .single();

        if (error) throw error;
        expenseSummaryService.invalidate();
        activityService.log({
            action: 'created',
            subject_type: 'expense',
            subject_id: data.id,
            subject_label: localized(data.item) || `Expense $${data.price}`,
        }).catch(() => {});
        notifyExpense(user.id, data);
        telegramNotificationsService.notifyExpenseCreated(data).catch(() => {});
        return data;
    },

    async createMany(items) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const rows = items.map(exp => ({
            user_id: user.id,
            category_id: exp.category_id || null,
            item: typeof exp.item === 'string' ? { en: exp.item } : (exp.item || { en: 'Expense' }),
            price: Number(exp.price) || 0,
            spent_on: exp.spent_on || new Date().toISOString().split('T')[0],
            receipt_url: exp.receipt_url || null,
        }));

        const { data, error } = await supabase
            .from('expenses')
            .insert(rows)
            .select();

        if (error) throw error;
        expenseSummaryService.invalidate();
        activityService.log({
            action: 'imported',
            subject_type: 'expense',
            subject_id: data?.[0]?.id || null,
            subject_label: `Imported ${rows.length} expenses`,
        }).catch(() => {});
        for (const expense of data || []) notifyExpense(user.id, expense);
        return data;
    },

    async exportList({
        categoryUuid = null,
        month = '',
        year = '',
        date = '',
        startDate = '',
        endDate = '',
        scope = 'mine',
        userUuid = '',
        search = '',
    } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const data = await fetchAllRows(() => {
            let query = supabase
                .from('expenses')
                .select(`
                    id,
                    item,
                    price,
                    spent_on,
                    receipt_url,
                    category:categories(id, name)
                `);

            if (scope === 'all') {
                if (userUuid) query = query.eq('user_id', userUuid);
            } else {
                query = query.eq('user_id', user.id);
            }

            if (categoryUuid) query = query.eq('category_id', categoryUuid);

            if (date) {
                query = query.eq('spent_on', date);
            } else if (startDate && endDate) {
                query = query.gte('spent_on', startDate).lte('spent_on', endDate);
            } else if (startDate) {
                query = query.gte('spent_on', startDate);
            } else if (endDate) {
                query = query.lte('spent_on', endDate);
            } else if (month && year) {
                const m = String(month).padStart(2, '0');
                const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
                query = query.gte('spent_on', `${year}-${m}-01`).lte('spent_on', `${year}-${m}-${daysInMonth}`);
            } else if (year) {
                query = query.gte('spent_on', `${year}-01-01`).lte('spent_on', `${year}-12-31`);
            }

            if (search) {
                query = query.or(`item->>en.ilike.%${search}%,item->>km.ilike.%${search}%`);
            }

            return query
                .order('spent_on', { ascending: false })
                .order('created_at', { ascending: false })
                .order('id', { ascending: false });
        });

        return (data || []).map(exp => ({
            id: exp.id,
            spent_on: exp.spent_on,
            category: localized(exp.category?.name) || 'Uncategorized',
            item: localized(exp.item) || '',
            price: Number(exp.price) || 0,
            receipt_url: exp.receipt_url || '',
        }));
    },

    async update(id, updates) {
        const payload = {
            updated_at: new Date().toISOString(),
        };
        if (updates.category_id !== undefined) payload.category_id = updates.category_id;
        if (updates.item !== undefined) payload.item = typeof updates.item === 'string' ? { en: updates.item } : updates.item;
        if (updates.price !== undefined) payload.price = updates.price;
        if (updates.spent_on !== undefined) payload.spent_on = updates.spent_on;
        if (updates.receipt_url !== undefined) payload.receipt_url = updates.receipt_url;

        const { data, error } = await supabase
            .from('expenses')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        expenseSummaryService.invalidate();
        activityService.log({
            action: 'updated',
            subject_type: 'expense',
            subject_id: id,
            subject_label: localized(data.item) || `Expense $${data.price}`,
        }).catch(() => {});
        return data;
    },

    async delete(id) {
        const { error } = await supabase
            .from('expenses')
            .delete()
            .eq('id', id);
        if (error) throw error;
        expenseSummaryService.invalidate();
        activityService.log({
            action: 'deleted',
            subject_type: 'expense',
            subject_id: id,
            subject_label: 'Expense',
        }).catch(() => {});
        return true;
    },

    async uploadReceipt(file) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const fileExt = file.name.split('.').pop() || 'jpg';
        const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${fileExt}`;
        const filePath = `${user.id}/receipts/${fileName}`;

        const { error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(filePath, file, { upsert: true });

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage
            .from('avatars')
            .getPublicUrl(filePath);

        return publicUrl;
    },

    async getExpensesIndex({
        page = 1,
        perPage = 25,
        search = '',
        categoryUuid = null,
        month = '',
        year = '',
        date = '',
        startDate = '',
        endDate = '',
        scope = 'mine',
        userUuid = '',
    } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { categoriesService } = await import('./categories');
        const { calendar } = await import('@/backend/lib/calendar');

        const categories = await categoriesService.list();

        let userMap = new Map();
        let usersList = [];
        if (scope === 'all') {
            try {
                const { data: usersData } = await supabase.rpc('expense_owners');
                if (usersData) {
                    usersList = usersData.map((u) => ({ id: u.id, uuid: u.id, name: u.name }));
                    usersData.forEach((u) => userMap.set(u.id, u.name));
                }
            } catch (e) {
                console.warn('Could not load users for expenses index:', e);
            }
        }

        let query = supabase
            .from('expenses')
            .select(`
                id,
                item,
                price,
                spent_on,
                receipt_url,
                created_at,
                category_id,
                user_id,
                category:categories(id, name, color, icon)
            `, { count: 'exact' });

        if (scope === 'all') {
            if (userUuid) {
                query = query.eq('user_id', userUuid);
            }
        } else {
            query = query.eq('user_id', user.id);
        }

        if (categoryUuid) {
            query = query.eq('category_id', categoryUuid);
        }

        if (date) {
            query = query.eq('spent_on', date);
        } else if (startDate && endDate) {
            query = query.gte('spent_on', startDate).lte('spent_on', endDate);
        } else if (startDate) {
            query = query.gte('spent_on', startDate);
        } else if (endDate) {
            query = query.lte('spent_on', endDate);
        } else if (month && year) {
            const m = String(month).padStart(2, '0');
            const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
            query = query.gte('spent_on', `${year}-${m}-01`).lte('spent_on', `${year}-${m}-${daysInMonth}`);
        } else if (year) {
            query = query.gte('spent_on', `${year}-01-01`).lte('spent_on', `${year}-12-31`);
        }

        if (search) {
            query = query.or(`item->>en.ilike.%${search}%,item->>km.ilike.%${search}%`);
        }

        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.max(1, Number(perPage) || 25);
        const from = (currentPage - 1) * pageSize;
        const to = from + pageSize - 1;

        const { data, count, error } = await query
            .order('spent_on', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to);

        if (error) throw error;

        // Group by day
        const dayMap = new Map();
        (data || []).forEach(exp => {
            const dateStr = exp.spent_on;
            if (!dayMap.has(dateStr)) {
                dayMap.set(dateStr, {
                    date: dateStr,
                    total: 0,
                    expenses: [],
                });
            }
            const group = dayMap.get(dateStr);
            const price = Number(exp.price || 0);
            group.total = Math.round((group.total + price) * 100) / 100;
            const itemName = localized(exp.item);
            const catName = localized(exp.category?.name);

            group.expenses.push({
                id: exp.id,
                uuid: exp.id,
                user_id: exp.user_id,
                item: itemName,
                price,
                spent_on: exp.spent_on,
                receipt_url: exp.receipt_url || null,
                category_uuid: exp.category?.id || exp.category_id,
                category: catName,
                category_color: exp.category?.color,
                category_icon: exp.category?.icon,
                owner: scope === 'all' ? (userMap.get(exp.user_id) || null) : null,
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
            categories: categories.map(c => ({
                id: c.id,
                uuid: c.id,
                name: c.name,
                color: c.color,
                icon: c.icon,
            })),
            users: usersList,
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
