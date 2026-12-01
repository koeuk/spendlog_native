import { supabase } from '@/backend/lib/supabase';
import { requireUserId } from '@/backend/lib/authUser';
import { activityService } from './activity';
import { expenseSummaryService } from './expenseSummary';
import { localized } from '@/backend/lib/i18n';

/**
 * Calculates the next run date given a date string (YYYY-MM-DD) and a frequency.
 * Handles month-end date clamping (e.g. Jan 31 -> Feb 28).
 */
export function advanceDate(dateStr, frequency) {
    if (!dateStr || typeof dateStr !== 'string') {
        const now = new Date();
        return now.toISOString().split('T')[0];
    }

    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(year, month - 1, day);

    switch (frequency) {
        case 'daily':
            date.setDate(date.getDate() + 1);
            break;
        case 'weekly':
            date.setDate(date.getDate() + 7);
            break;
        case 'monthly': {
            const targetMonth = date.getMonth() + 1;
            const targetYear = date.getFullYear() + Math.floor(targetMonth / 12);
            const normalizedMonth = targetMonth % 12;
            // Days in target month
            const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
            const clampedDay = Math.min(day, daysInTargetMonth);
            return `${targetYear}-${String(normalizedMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
        }
        case 'yearly': {
            const targetYear = year + 1;
            const isLeapDay = month === 2 && day === 29;
            const isTargetLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || (targetYear % 400 === 0);
            const clampedDay = isLeapDay && !isTargetLeap ? 28 : day;
            return `${targetYear}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
        }
        default:
            date.setMonth(date.getMonth() + 1);
            break;
    }

    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export const recurringService = {
    /**
     * Lists recurring rules with pagination, search, and filtering.
     */
    async list({ page = 1, perPage = 25, search = '', kind = null, active = null } = {}) {
        let query = supabase
            .from('recurring_rules')
            .select(`
                id,
                user_id,
                kind,
                category_id,
                title,
                amount,
                frequency,
                starts_on,
                ends_on,
                next_run_on,
                last_run_on,
                active,
                note,
                created_at,
                updated_at,
                category:categories(id, name, color, icon)
            `, { count: 'exact' });

        if (kind) {
            query = query.eq('kind', kind);
        }

        if (active !== null && active !== undefined) {
            query = query.eq('active', active);
        }

        if (search) {
            query = query.ilike('title', `%${search}%`);
        }

        const from = (page - 1) * perPage;
        const to = from + perPage - 1;

        const { data, count, error } = await query
            .order('active', { ascending: false })
            .order('next_run_on', { ascending: true })
            .order('created_at', { ascending: false })
            .range(from, to);

        if (error) throw error;

        // Fetch all active rules to compute estimated monthly recurring totals
        const { data: allActive } = await supabase
            .from('recurring_rules')
            .select('kind, amount, frequency, active')
            .eq('active', true);

        let monthlyExpenses = 0;
        let monthlyIncomes = 0;

        (allActive || []).forEach((rule) => {
            const amt = Number(rule.amount) || 0;
            let multiplier = 1;
            if (rule.frequency === 'daily') multiplier = 30;
            else if (rule.frequency === 'weekly') multiplier = 4.33;
            else if (rule.frequency === 'monthly') multiplier = 1;
            else if (rule.frequency === 'yearly') multiplier = 1 / 12;

            if (rule.kind === 'expense') {
                monthlyExpenses += amt * multiplier;
            } else if (rule.kind === 'income') {
                monthlyIncomes += amt * multiplier;
            }
        });

        return {
            data: (data || []).map(r => ({ ...r, uuid: r.id })),
            total: count || 0,
            page,
            perPage,
            lastPage: Math.ceil((count || 0) / perPage),
            summary: {
                monthlyExpenses: Math.round(monthlyExpenses * 100) / 100,
                monthlyIncomes: Math.round(monthlyIncomes * 100) / 100,
                activeCount: (allActive || []).length,
            },
        };
    },

    /**
     * Get a single recurring rule by ID.
     */
    async getById(id) {
        if (!id) return null;
        const { data, error } = await supabase
            .from('recurring_rules')
            .select('*, category:categories(id, name, color, icon)')
            .eq('id', id)
            .single();

        if (error) throw error;
        return data ? { ...data, uuid: data.id } : null;
    },

    /**
     * Create a new recurring rule.
     */
    async create(ruleData) {
        const userId = await requireUserId();
        const startsOn = ruleData.starts_on || new Date().toISOString().split('T')[0];
        const nextRunOn = ruleData.next_run_on || startsOn;

        const payload = {
            user_id: userId,
            kind: ruleData.kind || 'expense',
            category_id: ruleData.kind === 'expense' ? (ruleData.category_id || null) : null,
            title: ruleData.title,
            amount: Number(ruleData.amount),
            frequency: ruleData.frequency || 'monthly',
            starts_on: startsOn,
            ends_on: ruleData.ends_on || null,
            next_run_on: nextRunOn,
            active: ruleData.active !== undefined ? Boolean(ruleData.active) : true,
            note: ruleData.note || null,
        };

        const { data, error } = await supabase
            .from('recurring_rules')
            .insert(payload)
            .select('*, category:categories(id, name, color, icon)')
            .single();

        if (error) throw error;

        activityService.log({
            action: 'created',
            subject_type: 'recurring_rule',
            subject_id: data.id,
            subject_label: `${data.kind === 'expense' ? 'Expense' : 'Income'} rule: ${data.title}`,
        }).catch(() => {});

        // If starts_on is today or past, execute immediately to generate the initial transaction
        const todayStr = new Date().toISOString().split('T')[0];
        if (data.active && data.next_run_on <= todayStr) {
            await this.runRule(data);
        }

        return { ...data, uuid: data.id };
    },

    /**
     * Update an existing recurring rule.
     */
    async update(id, updates) {
        const payload = {
            updated_at: new Date().toISOString(),
        };

        if (updates.title !== undefined) payload.title = updates.title;
        if (updates.amount !== undefined) payload.amount = Number(updates.amount);
        if (updates.frequency !== undefined) payload.frequency = updates.frequency;
        if (updates.starts_on !== undefined) payload.starts_on = updates.starts_on;
        if (updates.ends_on !== undefined) payload.ends_on = updates.ends_on || null;
        if (updates.next_run_on !== undefined) payload.next_run_on = updates.next_run_on;
        if (updates.active !== undefined) payload.active = Boolean(updates.active);
        if (updates.note !== undefined) payload.note = updates.note || null;
        if (updates.category_id !== undefined) payload.category_id = updates.category_id || null;

        const { data, error } = await supabase
            .from('recurring_rules')
            .update(payload)
            .eq('id', id)
            .select('*, category:categories(id, name, color, icon)')
            .single();

        if (error) throw error;

        activityService.log({
            action: 'updated',
            subject_type: 'recurring_rule',
            subject_id: data.id,
            subject_label: `${data.kind === 'expense' ? 'Expense' : 'Income'} rule: ${data.title}`,
        }).catch(() => {});

        return { ...data, uuid: data.id };
    },

    /**
     * Toggle active state of a recurring rule.
     */
    async toggleActive(id, currentActive) {
        const newActive = !currentActive;
        return this.update(id, { active: newActive });
    },

    /**
     * Delete a recurring rule.
     */
    async delete(id) {
        const existing = await this.getById(id);

        const { error } = await supabase
            .from('recurring_rules')
            .delete()
            .eq('id', id);

        if (error) throw error;

        activityService.log({
            action: 'deleted',
            subject_type: 'recurring_rule',
            subject_id: id,
            subject_label: existing?.title || 'Recurring rule',
        }).catch(() => {});

        return true;
    },

    /**
     * Executes an occurrence of a rule, creating either an expense or income row,
     * and advances next_run_on.
     */
    async runRule(rule) {
        if (!rule || !rule.id) return;
        const userId = await requireUserId();
        const runDate = rule.next_run_on || new Date().toISOString().split('T')[0];

        if (rule.kind === 'expense') {
            const itemObj = { en: rule.title, km: rule.title };
            const { error: expError } = await supabase
                .from('expenses')
                .insert({
                    user_id: userId,
                    category_id: rule.category_id,
                    recurring_rule_id: rule.id,
                    item: itemObj,
                    price: rule.amount,
                    spent_on: runDate,
                });
            if (expError) {
                // If unique constraint conflict (already created for this date), ignore
                if (!expError.message?.includes('expenses_recurring_daily_idx')) {
                    console.error('Failed to create recurring expense entry:', expError);
                }
            } else {
                expenseSummaryService.invalidate();
            }
        } else if (rule.kind === 'income') {
            const { error: incError } = await supabase
                .from('incomes')
                .insert({
                    user_id: userId,
                    recurring_rule_id: rule.id,
                    source: rule.title,
                    amount: rule.amount,
                    received_on: runDate,
                    note: rule.note || null,
                });
            if (incError) {
                if (!incError.message?.includes('incomes_recurring_daily_idx')) {
                    console.error('Failed to create recurring income entry:', incError);
                }
            }
        }

        // Advance next_run_on
        const nextDate = advanceDate(runDate, rule.frequency);
        const shouldDeactivate = rule.ends_on && nextDate > rule.ends_on;

        const updatePayload = {
            last_run_on: runDate,
            next_run_on: nextDate,
            updated_at: new Date().toISOString(),
        };
        if (shouldDeactivate) {
            updatePayload.active = false;
        }

        await supabase
            .from('recurring_rules')
            .update(updatePayload)
            .eq('id', rule.id);

        activityService.log({
            action: 'executed',
            subject_type: 'recurring_rule',
            subject_id: rule.id,
            subject_label: `Triggered ${rule.kind}: ${rule.title} for ${runDate}`,
        }).catch(() => {});
    },

    /**
     * Checks all active rules and executes any that are due today or earlier.
     */
    async processPendingRules() {
        try {
            const todayStr = new Date().toISOString().split('T')[0];
            const { data: dueRules, error } = await supabase
                .from('recurring_rules')
                .select('*')
                .eq('active', true)
                .lte('next_run_on', todayStr);

            if (error || !dueRules?.length) return;

            for (const rule of dueRules) {
                await this.runRule(rule);
            }
        } catch (err) {
            console.error('Error processing pending recurring rules:', err);
        }
    },
};
