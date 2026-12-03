import { notifyHabit } from '@/services/appNotifications';
import { supabase } from '@/backend/lib/supabase';
import { activityService } from './activity';
import { telegramNotificationsService } from './telegramNotifications';
import { addDays, calculateHabitStats, normalizeTargetDays, toLocalDateStr } from '@/backend/lib/habits';

const habitCache = new Map();
let cacheEpoch = 0;
const CACHE_TTL_MS = 30 * 1000;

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

function enrichHabit(habit, logs, referenceDate) {
    const habitLogs = (logs || []).filter((l) => l.habit_id === habit.id);
    return {
        ...habit,
        uuid: habit.id,
        target_days: normalizeTargetDays(habit.target_days),
        target_value: Number(habit.target_value || 1),
        logs: habitLogs,
        stats: calculateHabitStats(habit, habitLogs, referenceDate),
    };
}

const HABIT_COLUMNS = 'id, user_id, name, description, color, icon, frequency, target_days, target_type, target_value, unit, is_archived, sort_order, created_at, updated_at';
const REMINDER_COLUMNS = ['reminder_time', 'reminder_tz'];

// Flips to false when the database predates 202611290003_habit_reminders.sql,
// so Habits keeps working (without reminders) until that migration is applied.
let reminderColumnsAvailable = true;

function habitColumns() {
    return reminderColumnsAvailable ? `${HABIT_COLUMNS}, ${REMINDER_COLUMNS.join(', ')}` : HABIT_COLUMNS;
}

export function isMissingReminderColumn(error) {
    const msg = String(error?.message || '');
    return /reminder_(time|tz)/.test(msg)
        && (['42703', 'PGRST204'].includes(error?.code) || /does not exist|schema cache/i.test(msg));
}

/** Runs `query()`; on a missing-reminder-column error, disables reminders and retries once. */
async function withReminderFallback(query) {
    const result = await query();
    if (!reminderColumnsAvailable || !isMissingReminderColumn(result?.error)) return result;
    reminderColumnsAvailable = false;
    return query();
}

function withoutReminderFields(row) {
    if (reminderColumnsAvailable) return row;
    const copy = { ...row };
    for (const key of REMINDER_COLUMNS) delete copy[key];
    return copy;
}

/** 'HH:MM' (or 'HH:MM:SS') -> 'HH:MM', anything else -> null. */
export function normalizeReminderTime(value) {
    const match = String(value || '').match(/^([01]\d|2[0-3]):([0-5]\d)/);
    return match ? `${match[1]}:${match[2]}` : null;
}

function browserTimeZone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
}

export const habitsService = {
    async list({ includeArchived = false, force = false, days = 180, referenceDate = toLocalDateStr() } = {}) {
        const userId = await currentUserId();
        if (!userId) return [];

        const cacheKey = `${userId}:${includeArchived ? 'all' : 'active'}:${days}:${referenceDate}`;
        const cached = habitCache.get(cacheKey);
        if (cached && (cached.pending || (!force && cached.expiresAt > Date.now()))) {
            return cached.promise;
        }

        const entry = { pending: true, expiresAt: 0, promise: null };
        const sinceDate = addDays(toLocalDateStr(), -Math.max(30, days));

        entry.promise = (async () => {
            try {
                const habitsQuery = () => {
                    let query = supabase
                        .from('habits')
                        .select(habitColumns())
                        .eq('user_id', userId)
                        .order('sort_order', { ascending: true })
                        .order('created_at', { ascending: false });
                    if (!includeArchived) query = query.eq('is_archived', false);
                    return query;
                };

                const [habitsRes, logsRes] = await Promise.all([
                    withReminderFallback(habitsQuery),
                    supabase
                        .from('habit_logs')
                        .select('id, habit_id, logged_on, value, completed, note, created_at, updated_at')
                        .eq('user_id', userId)
                        .gte('logged_on', sinceDate)
                        .order('logged_on', { ascending: false }),
                ]);

                if (habitsRes.error) throw habitsRes.error;
                if (logsRes.error) throw logsRes.error;

                if (await currentUserId() !== userId || habitCache.get(cacheKey) !== entry) {
                    return [];
                }

                entry.expiresAt = Date.now() + CACHE_TTL_MS;
                const logs = logsRes.data || [];
                return (habitsRes.data || []).map((habit) => enrichHabit(habit, logs, referenceDate));
            } catch (error) {
                if (habitCache.get(cacheKey) === entry) habitCache.delete(cacheKey);
                throw error;
            } finally {
                entry.pending = false;
            }
        })();

        habitCache.set(cacheKey, entry);
        return entry.promise;
    },

    async listSafe(options = {}) {
        try {
            return await this.list(options);
        } catch {
            return [];
        }
    },

    invalidateCache() {
        habitCache.clear();
        cacheEpoch++;
    },

    async getById(id, { days = 365, referenceDate = toLocalDateStr() } = {}) {
        if (!id || id === ':id') return null;
        const userId = await requireUserId();
        const epoch = cacheEpoch;
        const sinceDate = addDays(toLocalDateStr(), -days);

        const [habitRes, logsRes] = await Promise.all([
            withReminderFallback(() => supabase
                .from('habits')
                .select(habitColumns())
                .eq('id', id)
                .eq('user_id', userId)
                .single()),
            supabase
                .from('habit_logs')
                .select('id, habit_id, logged_on, value, completed, note, created_at, updated_at')
                .eq('habit_id', id)
                .eq('user_id', userId)
                .gte('logged_on', sinceDate)
                .order('logged_on', { ascending: false }),
        ]);

        if (habitRes.error) throw habitRes.error;
        if (logsRes.error) throw logsRes.error;
        if (await currentUserId() !== userId || epoch !== cacheEpoch) return null;
        if (!habitRes.data) return null;

        return enrichHabit(habitRes.data, logsRes.data || [], referenceDate);
    },

    async create(payload) {
        const userId = await requireUserId();
        const name = String(payload?.name || '').trim();
        if (!name) throw new Error('Habit name is required.');

        const targetType = payload?.target_type === 'measurable' ? 'measurable' : 'boolean';
        const targetValue = targetType === 'measurable' ? Math.max(0.01, Number(payload?.target_value) || 1) : 1;
        const unit = targetType === 'measurable' ? (String(payload?.unit || '').trim() || null) : null;
        const frequency = ['daily', 'weekly', 'custom_days'].includes(payload?.frequency) ? payload.frequency : 'daily';

        const row = {
                user_id: userId,
                name,
                description: payload?.description ? String(payload.description).trim() || null : null,
                color: payload?.color || 'green',
                icon: payload?.icon ?? 'flame',
                frequency,
                target_days: normalizeTargetDays(payload?.target_days),
                target_type: targetType,
                target_value: targetValue,
                unit,
                reminder_time: normalizeReminderTime(payload?.reminder_time),
                reminder_tz: normalizeReminderTime(payload?.reminder_time) ? browserTimeZone() : null,
                is_archived: false,
                sort_order: Number(payload?.sort_order) || 0,
        };
        const { data, error } = await withReminderFallback(() => supabase
            .from('habits')
            .insert(withoutReminderFields(row))
            .select()
            .single());

        if (error) throw error;
        await ensureCurrentUser(userId);
        this.invalidateCache();
        activityService.log({
            expectedUserId: userId,
            action: 'created',
            subject_type: 'habit',
            subject_id: data.id,
            subject_label: data.name || 'Habit',
        }).catch(() => {});

        return enrichHabit(data, []);
    },

    async update(id, updates) {
        const userId = await requireUserId();
        const patch = {
            updated_at: new Date().toISOString(),
        };

        if (updates.name !== undefined) {
            const name = String(updates.name || '').trim();
            if (!name) throw new Error('Habit name is required.');
            patch.name = name;
        }
        if (updates.description !== undefined) {
            patch.description = updates.description ? String(updates.description).trim() || null : null;
        }
        if (updates.color !== undefined) patch.color = updates.color || 'green';
        if (updates.icon !== undefined) patch.icon = updates.icon ?? null;
        if (updates.frequency !== undefined) {
            patch.frequency = ['daily', 'weekly', 'custom_days'].includes(updates.frequency) ? updates.frequency : 'daily';
        }
        if (updates.target_days !== undefined) patch.target_days = normalizeTargetDays(updates.target_days);
        if (updates.target_type !== undefined) {
            patch.target_type = updates.target_type === 'measurable' ? 'measurable' : 'boolean';
        }
        if (updates.target_value !== undefined) {
            patch.target_value = patch.target_type === 'boolean' ? 1 : Math.max(0.01, Number(updates.target_value) || 1);
        }
        if (updates.unit !== undefined) {
            patch.unit = patch.target_type === 'boolean' ? null : (String(updates.unit || '').trim() || null);
        }
        if (updates.reminder_time !== undefined) {
            patch.reminder_time = normalizeReminderTime(updates.reminder_time);
            patch.reminder_tz = patch.reminder_time ? browserTimeZone() : null;
        }
        if (updates.is_archived !== undefined) patch.is_archived = Boolean(updates.is_archived);
        if (updates.sort_order !== undefined) patch.sort_order = Number(updates.sort_order) || 0;

        const { data, error } = await withReminderFallback(() => supabase
            .from('habits')
            .update(withoutReminderFields(patch))
            .eq('id', id)
            .eq('user_id', userId)
            .select()
            .single());

        if (error) throw error;
        await ensureCurrentUser(userId);
        this.invalidateCache();
        activityService.log({
            expectedUserId: userId,
            action: 'updated',
            subject_type: 'habit',
            subject_id: id,
            subject_label: data.name || 'Habit',
        }).catch(() => {});

        return data;
    },

    async delete(id) {
        const userId = await requireUserId();
        const { error } = await supabase
            .from('habits')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);

        if (error) throw error;
        await ensureCurrentUser(userId);
        this.invalidateCache();
        activityService.log({
            expectedUserId: userId,
            action: 'deleted',
            subject_type: 'habit',
            subject_id: id,
            subject_label: 'Habit',
        }).catch(() => {});

        return true;
    },

    async toggleCheckIn(habit, loggedOn, { completed, value, note } = {}) {
        const userId = await requireUserId();
        const target = Number(habit?.target_value || 1);

        if (completed === false) {
            const { error } = await supabase
                .from('habit_logs')
                .delete()
                .eq('user_id', userId)
                .eq('habit_id', habit.id)
                .eq('logged_on', loggedOn);

            if (error) throw error;
            await ensureCurrentUser(userId);
            this.invalidateCache();
            return null;
        }

        const nextValue = value !== undefined ? Math.max(0, Number(value) || 0) : target;
        const isDone = nextValue >= target;
        const notePatch = note !== undefined ? { note: String(note || '').trim() || null } : {};
        const updatePayload = {
            value: nextValue,
            completed: isDone,
            ...notePatch,
            updated_at: new Date().toISOString(),
        };

        // Check-then-insert/update avoids ON CONFLICT DO UPDATE requiring UPDATE
        // grants on immutable owner/link columns (user_id, habit_id, logged_on).
        const { data: existing, error: lookupError } = await supabase
            .from('habit_logs')
            .select('id')
            .eq('user_id', userId)
            .eq('habit_id', habit.id)
            .eq('logged_on', loggedOn)
            .maybeSingle();

        if (lookupError) throw lookupError;

        let data;
        if (existing?.id) {
            const res = await supabase
                .from('habit_logs')
                .update(updatePayload)
                .eq('id', existing.id)
                .eq('user_id', userId)
                .select()
                .single();
            if (res.error) throw res.error;
            data = res.data;
        } else {
            const insertRes = await supabase
                .from('habit_logs')
                .insert({
                    user_id: userId,
                    habit_id: habit.id,
                    logged_on: loggedOn,
                    value: nextValue,
                    completed: isDone,
                    ...notePatch,
                })
                .select()
                .single();

            if (insertRes.error?.code === '23505') {
                const retryRes = await supabase
                    .from('habit_logs')
                    .update(updatePayload)
                    .eq('user_id', userId)
                    .eq('habit_id', habit.id)
                    .eq('logged_on', loggedOn)
                    .select()
                    .single();
                if (retryRes.error) throw retryRes.error;
                data = retryRes.data;
            } else {
                if (insertRes.error) throw insertRes.error;
                data = insertRes.data;
            }
        }

        await ensureCurrentUser(userId);
        this.invalidateCache();
        if (isDone) {
            notifyHabit(userId, habit.id, habit.name || 'Habit', loggedOn);
            telegramNotificationsService.notifyHabitCheckIn(habit, loggedOn).catch(() => {});
        }
        return data;
    },
};
