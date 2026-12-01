import { fetchAllRows } from '@/backend/lib/fetchAllRows';
import { supabase } from '@/backend/lib/supabase';
import { activityService } from './activity';

let cachedAppSettings = null;
let inFlightSettingsPromise = null;
let lastSettingsFetched = 0;
const SETTINGS_CACHE_TTL_MS = 120 * 1000; // 2 minutes
const settingListeners = new Set();

export const settingsService = {
    subscribe(fn) {
        settingListeners.add(fn);
        return () => settingListeners.delete(fn);
    },

    notify(settings) {
        settingListeners.forEach((fn) => {
            try {
                fn(settings);
            } catch (err) {
                console.error('Error in settings listener:', err);
            }
        });
    },

    async getAppSettings({ force = false } = {}) {
        if (!force && cachedAppSettings && (Date.now() - lastSettingsFetched < SETTINGS_CACHE_TTL_MS)) {
            return cachedAppSettings;
        }

        if (inFlightSettingsPromise) {
            return inFlightSettingsPromise;
        }

        inFlightSettingsPromise = (async () => {
            try {
                const { data, error } = await supabase
                    .from('app_settings')
                    .select('*')
                    .limit(1)
                    .maybeSingle();

                const fallback = {
                    app_name: 'SpendLog',
                    copyright_holder: 'SpendLog',
                    button_color: '#10b981',
                    body_color: '#f3f4f6',
                    spending_guidance_enabled: true,
                    khr_per_usd: 4000,
                    default_currency: 'USD',
                };

                if (error) {
                    console.error('Error fetching app settings:', error);
                    return cachedAppSettings || fallback;
                }

                cachedAppSettings = data || fallback;
                lastSettingsFetched = Date.now();
                return cachedAppSettings;
            } finally {
                inFlightSettingsPromise = null;
            }
        })();

        return inFlightSettingsPromise;
    },

    invalidateSettingsCache() {
        cachedAppSettings = null;
        inFlightSettingsPromise = null;
        lastSettingsFetched = 0;
    },

    async updateAppSettings(updates) {
        const { data: existing } = await supabase
            .from('app_settings')
            .select('id')
            .limit(1)
            .maybeSingle();

        let result;
        if (existing) {
            const { data, error } = await supabase
                .from('app_settings')
                .update({
                    ...updates,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', existing.id)
                .select()
                .single();
            if (error) throw error;
            result = data;
        } else {
            const { data, error } = await supabase
                .from('app_settings')
                .insert(updates)
                .select()
                .single();
            if (error) throw error;
            result = data;
        }

        this.invalidateSettingsCache();
        this.notify(result);

        const currencyLabel = updates.khr_per_usd !== undefined
            ? `Exchange rate (1 USD = ${updates.khr_per_usd} KHR)`
            : (updates.default_currency ? `Default currency: ${updates.default_currency}` : 'Currency');

        activityService.log({
            action: 'updated',
            subject_type: 'settings',
            subject_label: updates.app_name ? `App name: ${updates.app_name}` : (updates.button_color ? 'Colours' : (updates.default_currency || updates.khr_per_usd ? currencyLabel : 'Appearance')),
        }).catch(() => {});
        return result;
    },

    // Users administration
    async listUsers() {
        // Get all users
        const { data: users, error: usersError } = await supabase
            .from('users')
            .select('*')
            .order('created_at', { ascending: false });

        if (usersError) throw usersError;
        
        if (!users || users.length === 0) {
            return [];
        }

        // Get expense counts for each user
        const userIds = users.map(u => u.id);
        // Paged: one request is capped at 1,000 rows, which undercounts busy accounts.
        let expenseCounts;
        try {
            expenseCounts = await fetchAllRows(() => supabase
                .from('expenses')
                .select('id, user_id')
                .in('user_id', userIds)
                .order('id', { ascending: true }));
        } catch (countsError) {
            console.error('Failed to fetch expense counts:', countsError);
            // Return users without counts if the query fails
            return users.map(u => ({ ...u, expenses_count: 0 }));
        }

        // Count expenses per user
        const countMap = {};
        (expenseCounts || []).forEach(expense => {
            countMap[expense.user_id] = (countMap[expense.user_id] || 0) + 1;
        });

        // Merge counts into users
        return users.map(u => ({
            ...u,
            expenses_count: countMap[u.id] || 0,
        }));
    },

    async updateUserRole(userId, role) {
        const { data, error } = await supabase
            .from('users')
            .update({ role, updated_at: new Date().toISOString() })
            .eq('id', userId)
            .select()
            .single();
        if (error) throw error;
        activityService.log({
            action: 'updated',
            subject_type: 'user',
            subject_id: userId,
            subject_label: `Role changed to ${role} (${data.name || data.email})`,
        }).catch(() => {});
        return data;
    },

    async updateUserStatus(userId, status) {
        const { data, error } = await supabase
            .from('users')
            .update({ status, updated_at: new Date().toISOString() })
            .eq('id', userId)
            .select()
            .single();
        if (error) throw error;
        activityService.log({
            action: 'updated',
            subject_type: 'user',
            subject_id: userId,
            subject_label: `Status changed to ${status} (${data.name || data.email})`,
        }).catch(() => {});
        return data;
    },

    async updateUserPermissions(userId, permissions) {
        const { data, error } = await supabase.from('users')
            .update({ permissions, updated_at: new Date().toISOString() })
            .eq('id', userId).select('id, permissions').single();
        if (error) throw error;
        if (!data) throw new Error('Permissions could not be saved.');
        return data;
    },

    async getUserById(userId) {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('id', userId)
            .single();
        if (error) throw error;
        return data;
    },

    async deleteUser(userId) {
        const { data, error } = await supabase.functions.invoke('delete-user', { body: { user_id: userId } });
        if (error) {
            let code = 'unavailable';
            try { code = (await error.context?.json())?.code || code; } catch { /* Gateway errors may not be JSON. */ }
            const messages = {
                unauthorized: 'Your session expired. Sign in again before deleting this user.',
                forbidden: 'Only active administrators can delete users.',
                cannot_delete_self: 'You cannot delete your own account here.',
                protected_account: 'Only a super administrator can delete this account.',
                user_not_found: 'This user no longer exists. Refresh the user list.',
                storage_cleanup_failed: 'Could not remove this user’s uploaded files. The account was not deleted. Please try again.',
                account_delete_failed: 'The account could not be deleted. Check for linked records or shared uploaded files.',
                deletion_not_confirmed: 'Could not confirm account deletion. Refresh the user list before trying again.',
                not_configured: 'User deletion is not configured on the server.',
            };
            throw new Error(messages[code] || 'Could not delete this user. Check that the delete-user server function is deployed and try again.');
        }
        if (data?.deleted_user_id !== userId.toLowerCase()) throw new Error('The server did not confirm user deletion. Refresh the user list and try again.');
        activityService.log({
            action: 'deleted',
            subject_type: 'user',
            subject_id: userId,
            subject_label: 'User',
        }).catch(() => {});
        return true;
    },

    // FAQs
    async listFaqs(isAdmin = false) {
        let query = supabase.from('faqs').select('*').order('position');
        if (!isAdmin) {
            query = query.eq('status', 'published');
        }
        const { data, error } = await query;
        if (error) throw error;
        return (data || []).map(f => ({
            ...f,
            id: f.id,
            uuid: f.uuid || f.id,
        }));
    },

    async createFaq(faq) {
        const { data, error } = await supabase
            .from('faqs')
            .insert({
                question: typeof faq.question === 'string' ? { en: faq.question } : faq.question,
                answer: typeof faq.answer === 'string' ? { en: faq.answer } : faq.answer,
                status: faq.status || 'draft',
                position: faq.position || 0,
            })
            .select()
            .single();
        if (error) throw error;
        const qText = typeof data.question === 'object' && data.question !== null
            ? (data.question.en || Object.values(data.question)[0] || 'Help entry')
            : (data.question || 'Help entry');
        activityService.log({
            action: 'created',
            subject_type: 'faq',
            subject_id: data.id,
            subject_label: qText,
        }).catch(() => {});
        return data;
    },

    async updateFaq(id, updates) {
        const { data, error } = await supabase
            .from('faqs')
            .update({
                ...updates,
                updated_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        const qText = typeof data.question === 'object' && data.question !== null
            ? (data.question.en || Object.values(data.question)[0] || 'Help entry')
            : (data.question || 'Help entry');
        activityService.log({
            action: 'updated',
            subject_type: 'faq',
            subject_id: id,
            subject_label: qText,
        }).catch(() => {});
        return data;
    },

    async deleteFaq(id) {
        const { error } = await supabase
            .from('faqs')
            .delete()
            .eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'faq',
            subject_id: id,
            subject_label: 'Help entry',
        }).catch(() => {});
        return true;
    },

    // Pages (about, privacy)
    async listPages() {
        const { data, error } = await supabase
            .from('pages')
            .select('*')
            .order('slug');
        if (error) throw error;
        return data || [];
    },

    async getPageBySlug(slug) {
        const { data, error } = await supabase
            .from('pages')
            .select('*')
            .eq('slug', slug)
            .single();
        if (error) throw error;
        return data;
    },

    async updatePage(id, updates) {
        const { data, error } = await supabase
            .from('pages')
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
            subject_type: 'page',
            subject_id: id,
            subject_label: data.title ? (typeof data.title === 'object' ? data.title.en : data.title) : (data.slug || 'Page'),
        }).catch(() => {});
        return data;
    },
};
