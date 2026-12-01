import { supabase } from '@/backend/lib/supabase';
import { calculateHabitStats, getCurrentWeekProgress, toLocalDateStr } from '@/backend/lib/habits';

function extractText(value, fallback = '') {
    if (!value) return fallback;
    if (typeof value === 'string') return value;
    if (typeof value === 'object') return value.en || value.km || Object.values(value).find(Boolean) || fallback;
    return String(value);
}

const SAFE_COLUMNS = [
    'id',
    'user_id',
    'enabled',
    'bot_id',
    'bot_username',
    'bot_token_hint',
    'has_bot_token',
    'chat_id',
    'notify_habits',
    'notify_budget',
    'notify_borrowings',
    'notify_expenses',
    'expense_alert_threshold',
    'last_tested_at',
    'last_error',
    'created_at',
    'updated_at',
].join(', ');

export const BOT_TOKEN_RE = /^[0-9]{4,30}:[A-Za-z0-9_-]{10,}$/;
export const BOT_ID_RE = /^[0-9]{4,30}$/;
export const CHAT_ID_RE = /^-?[0-9]{3,30}$/;

const CACHE_TTL_MS = 60 * 1000;
const settingsCache = new Map();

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

function defaultSettings(userId = null) {
    return {
        id: null,
        user_id: userId,
        enabled: false,
        bot_id: '',
        bot_username: '',
        bot_token_hint: '',
        has_bot_token: false,
        chat_id: '',
        notify_habits: true,
        notify_budget: true,
        notify_borrowings: true,
        notify_expenses: false,
        expense_alert_threshold: 0,
        last_tested_at: null,
        last_error: null,
    };
}

export function extractBotIdFromToken(token) {
    const clean = String(token || '').trim();
    if (!BOT_TOKEN_RE.test(clean)) return '';
    return clean.split(':')[0] || '';
}

async function parseEdgeError(error, data) {
    if (data?.message) return data.message;
    const context = error?.context;
    if (context && typeof context.json === 'function') {
        try {
            const payload = await context.json();
            if (payload?.message) return payload.message;
            if (payload?.code === 'not_configured') return 'Telegram notification service is not configured on Supabase.';
            if (payload?.code) return payload.code;
        } catch {
            // ignore non-JSON body
        }
    }
    const status = context?.status || error?.status;
    if (status === 404 || String(error?.message || '').includes('Failed to send a request')) {
        return 'Telegram notify Edge Function is not deployed yet (supabase/functions/telegram-notify).';
    }
    return error?.message || 'Telegram request failed.';
}

async function invokeNotifyFunction(payload) {
    if (typeof supabase.functions?.invoke !== 'function') {
        throw new Error('Telegram notify Edge Function is unavailable.');
    }
    const { data, error } = await supabase.functions.invoke('telegram-notify', { body: payload });
    if (error) {
        const message = await parseEdgeError(error, data);
        throw new Error(message);
    }
    if (data?.code && data?.ok !== true) {
        throw new Error(data.message || data.code);
    }
    return data;
}

export const telegramNotificationsService = {
    invalidateCache() {
        settingsCache.clear();
    },

    async getSettings({ force = false } = {}) {
        const userId = await currentUserId();
        if (!userId) return defaultSettings(null);

        const cached = settingsCache.get(userId);
        if (cached && (cached.pending || (!force && cached.expiresAt > Date.now()))) {
            return cached.promise;
        }

        const entry = { pending: true, expiresAt: 0, promise: null };
        entry.promise = (async () => {
            try {
                const { data, error } = await supabase
                    .from('telegram_settings')
                    .select(SAFE_COLUMNS)
                    .eq('user_id', userId)
                    .maybeSingle();

                if (error) throw error;
                if (await currentUserId() !== userId || settingsCache.get(userId) !== entry) {
                    return defaultSettings(userId);
                }

                const normalized = data && !Array.isArray(data)
                    ? {
                        ...defaultSettings(userId),
                        ...data,
                        bot_id: data.bot_id || '',
                        bot_username: data.bot_username || '',
                        bot_token_hint: data.bot_token_hint || '',
                        chat_id: data.chat_id || '',
                        expense_alert_threshold: Number(data.expense_alert_threshold || 0),
                    }
                    : defaultSettings(userId);

                entry.expiresAt = Date.now() + CACHE_TTL_MS;
                return normalized;
            } catch (err) {
                if (settingsCache.get(userId) === entry) settingsCache.delete(userId);
                throw err;
            } finally {
                entry.pending = false;
            }
        })();

        settingsCache.set(userId, entry);
        return entry.promise;
    },

    async getSettingsSafe() {
        try {
            return await this.getSettings();
        } catch {
            return null;
        }
    },

    async saveSettings(payload) {
        const userId = await requireUserId();

        const rawToken = typeof payload?.bot_token === 'string' ? payload.bot_token.trim() : '';
        if (rawToken && !BOT_TOKEN_RE.test(rawToken)) {
            throw new Error('Invalid Telegram bot token format. Expected format: 123456789:ABC...');
        }

        let botId = typeof payload?.bot_id === 'string' || typeof payload?.bot_id === 'number'
            ? String(payload.bot_id).trim()
            : '';
        if (!botId && rawToken) {
            botId = extractBotIdFromToken(rawToken);
        }
        if (botId && !BOT_ID_RE.test(botId)) {
            throw new Error('Bot ID must contain digits only.');
        }

        const chatId = typeof payload?.chat_id === 'string' || typeof payload?.chat_id === 'number'
            ? String(payload.chat_id).trim()
            : '';
        if (chatId && !CHAT_ID_RE.test(chatId)) {
            throw new Error('Chat ID must be numeric (for groups/channels it may start with -).');
        }

        const threshold = Math.max(0, Number(payload?.expense_alert_threshold) || 0);

        const writeFields = {
            enabled: Boolean(payload?.enabled),
            bot_id: botId || null,
            chat_id: chatId || null,
            notify_habits: payload?.notify_habits !== false,
            notify_budget: payload?.notify_budget !== false,
            notify_borrowings: payload?.notify_borrowings !== false,
            notify_expenses: Boolean(payload?.notify_expenses),
            expense_alert_threshold: threshold,
        };

        if (payload?.clear_token) {
            writeFields.bot_token = null;
        } else if (rawToken) {
            writeFields.bot_token = rawToken;
        }

        const { data: existing, error: lookupError } = await supabase
            .from('telegram_settings')
            .select('id')
            .eq('user_id', userId)
            .maybeSingle();

        if (lookupError) throw lookupError;

        let savedRow;
        if (existing?.id) {
            const { data, error } = await supabase
                .from('telegram_settings')
                .update({
                    ...writeFields,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', existing.id)
                .eq('user_id', userId)
                .select(SAFE_COLUMNS)
                .single();
            if (error) throw error;
            savedRow = data;
        } else {
            const { data, error } = await supabase
                .from('telegram_settings')
                .insert({
                    user_id: userId,
                    ...writeFields,
                })
                .select(SAFE_COLUMNS)
                .single();
            if (error) throw error;
            savedRow = data;
        }

        this.invalidateCache();
        return savedRow;
    },

    async detectChats(botToken = '') {
        await requireUserId();
        return invokeNotifyFunction({
            action: 'detect_chat',
            ...(botToken ? { bot_token: String(botToken).trim() } : {}),
        });
    },

    async sendTestAlert({ bot_token = '', chat_id = '' } = {}) {
        await requireUserId();
        const res = await invokeNotifyFunction({
            action: 'test',
            ...(bot_token ? { bot_token: String(bot_token).trim() } : {}),
            ...(chat_id ? { chat_id: String(chat_id).trim() } : {}),
        });
        this.invalidateCache();
        return res;
    },

    async sendDailySummary(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
        await requireUserId();
        return invokeNotifyFunction({
            action: 'send_summary',
            time_zone: timeZone || 'UTC',
        });
    },

    async sendAlert(type, payload, { force = false } = {}) {
        if (typeof supabase.functions?.invoke !== 'function') return null;
        return invokeNotifyFunction({
            action: 'send_alert',
            type,
            payload,
            force,
        });
    },

    async notifyExpenseCreated(expense) {
        try {
            const settings = await this.getSettingsSafe();
            if (!settings?.enabled || !settings?.chat_id || !settings?.notify_expenses) return null;
            const price = Number(expense?.price || 0);
            if (settings.expense_alert_threshold > 0 && price < settings.expense_alert_threshold) {
                return null;
            }
            return await this.sendAlert('expense', {
                item: extractText(expense?.item, 'Expense'),
                price,
                spent_on: expense?.spent_on || '',
            });
        } catch {
            return null;
        }
    },

    async notifyHabitCheckIn(habit, loggedOn) {
        try {
            const settings = await this.getSettingsSafe();
            if (!settings?.enabled || !settings?.chat_id || !settings?.notify_habits) return null;

            const todayStr = toLocalDateStr();
            const existingLogs = Array.isArray(habit?.logs) ? [...habit.logs] : [];
            const hasDay = existingLogs.some((l) => String(l.logged_on || '').slice(0, 10) === loggedOn);
            const nextLogs = hasDay
                ? existingLogs
                : [{ logged_on: loggedOn, completed: true, value: habit?.target_value || 1 }, ...existingLogs];
            const stats = calculateHabitStats(habit, nextLogs, todayStr);
            const week = getCurrentWeekProgress(habit, stats.completedSet, todayStr);

            return await this.sendAlert('habit', {
                name: habit?.name || 'Habit',
                streak: stats.currentStreak,
                weekDone: week.done,
                weekTarget: week.target,
            });
        } catch {
            return null;
        }
    },
};
