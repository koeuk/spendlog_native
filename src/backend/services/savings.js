import { supabase } from '@/backend/lib/supabase';
import { requireUserId } from '@/backend/lib/authUser';
import { resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { paginationParams, paginationMeta } from '@/backend/lib/pagination';
import { activityService } from './activity';

function isMissingRpcError(error) {
    if (!error) return false;
    const msg = error.message || '';
    return error.code === 'PGRST202' ||
           error.status === 404 ||
           error.statusCode === 404 ||
           msg.includes('Could not find the function') ||
           msg.includes('savings_summary') ||
           msg.includes('404');
}

export const savingsService = {
    async forMonth(monthString, { page = 1, perPage = 25 } = {}) {
        const period = resolveExpensePeriod('month', monthString);
        const { startDate, endDate } = period;
        const userId = await requireUserId();
        const paging = paginationParams(page, perPage);

        const [
            { data: plan, error: pError },
            { data: entries, error: eError },
            savingsRpcResult,
        ] = await Promise.all([
            supabase.from('savings_plans')
                .select('id, month, amount')
                .eq('user_id', userId)
                .eq('month', startDate)
                .maybeSingle(),
            supabase.from('savings_entries')
                .select('id, amount, source, saved_on, note')
                .eq('user_id', userId)
                .gte('saved_on', startDate)
                .lte('saved_on', endDate)
                .order('saved_on', { ascending: false })
                .order('id', { ascending: false })
                .range(paging.from, paging.to),
            Promise.resolve(supabase.rpc('savings_summary', { p_start: startDate, p_end: endDate }))
                .catch(err => ({ error: err, data: null })),
        ]);

        if (pError) throw pError;
        if (eError) throw eError;

        let totals = savingsRpcResult?.data;
        if (savingsRpcResult?.error) {
            if (!isMissingRpcError(savingsRpcResult.error)) {
                throw savingsRpcResult.error;
            }
        }
        if (!totals) {
            // Fallback when RPC is not in schema cache
            const { data: allEntries, error: allErr } = await supabase
                .from('savings_entries')
                .select('amount, saved_on')
                .eq('user_id', userId);
            if (allErr) throw allErr;

            let balance = 0;
            let deposits = 0;
            let withdrawals = 0;
            let count = 0;
            for (const item of (allEntries || [])) {
                const amt = Number(item.amount) || 0;
                balance += amt;
                if (item.saved_on >= startDate && item.saved_on <= endDate) {
                    count += 1;
                    if (amt > 0) deposits += amt;
                    else if (amt < 0) withdrawals += -amt;
                }
            }
            totals = { balance, deposits, withdrawals, count };
        }

        const totalBalance = Number(totals.balance);
        const monthDeposits = Number(totals.deposits);
        const monthWithdrawals = Number(totals.withdrawals);

        const planAmount = plan ? Number(plan.amount) : null;
        let percent = null;
        if (planAmount && planAmount > 0) {
            percent = Math.round((monthDeposits / planAmount) * 100);
        }
        const remaining = planAmount ? Math.max(0, planAmount - monthDeposits) : 0;
        let status = 'ok';
        if (percent !== null) {
            if (percent >= 100) status = 'met';
            else if (percent >= 80) status = 'close';
        }

        return {
            month: period.anchor,
            pagination: paginationMeta(Number(totals.count), paging, '/savings', { month: period.anchor }, (entries || []).length),
            plan: plan ? {
                id: plan.id,
                uuid: plan.id,
                amount: planAmount,
                percent,
                saved: monthDeposits,
            } : null,
            entries: (entries || []).map(e => ({
                id: e.id,
                uuid: e.id,
                amount: Math.abs(Number(e.amount)),
                raw_amount: Number(e.amount),
                type: Number(e.amount) < 0 ? 'withdraw' : 'deposit',
                source: e.source,
                saved_on: e.saved_on,
                note: e.note,
            })),
            totals: {
                balance: totalBalance,
                deposits: monthDeposits,
                withdrawals: monthWithdrawals,
            },
            summary: {
                total_saved: totalBalance,
                saved_this_month: monthDeposits - monthWithdrawals,
                planned: planAmount || 0,
                percent: percent || 0,
                remaining,
                status,
            },
        };
    },

    async getEntryById(id) {
        const { data, error } = await supabase
            .from('savings_entries')
            .select('*')
            .eq('id', id)
            .single();
        if (error) throw error;
        return {
            ...data,
            uuid: data.id,
            amount: Math.abs(Number(data.amount)),
            type: Number(data.amount) < 0 ? 'withdraw' : 'deposit',
        };
    },

    async upsertPlan({ month, amount }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const [year, monthNum] = month.split('-').map(Number);
        const startOfMonth = new Date(Date.UTC(year, monthNum - 1, 1)).toISOString().split('T')[0];

        const { data: existing } = await supabase
            .from('savings_plans')
            .select('id')
            .eq('user_id', user.id)
            .eq('month', startOfMonth)
            .maybeSingle();

        if (existing) {
            const { data, error } = await supabase
                .from('savings_plans')
                .update({
                    amount,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', existing.id)
                .select()
                .single();
            if (error) throw error;
            activityService.log({
                action: 'updated',
                subject_type: 'savings_plan',
                subject_id: data.id,
                subject_label: `Savings Plan $${amount} for ${month}`,
            }).catch(() => {});
            return data;
        } else {
            const { data, error } = await supabase
                .from('savings_plans')
                .insert({
                    user_id: user.id,
                    month: startOfMonth,
                    amount,
                })
                .select()
                .single();
            if (error) throw error;
            activityService.log({
                action: 'created',
                subject_type: 'savings_plan',
                subject_id: data.id,
                subject_label: `Savings Plan $${amount} for ${month}`,
            }).catch(() => {});
            return data;
        }
    },

    async deletePlan(id) {
        const { error } = await supabase
            .from('savings_plans')
            .delete()
            .eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'savings_plan',
            subject_id: id,
            subject_label: 'Savings Plan',
        }).catch(() => {});
        return true;
    },

    async createEntry(entry) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('savings_entries')
            .insert({
                user_id: user.id,
                amount: entry.amount,
                source: entry.source || null,
                saved_on: entry.saved_on,
                note: entry.note || null,
            })
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'created',
            subject_type: 'savings_entry',
            subject_id: data.id,
            subject_label: `Saved $${data.amount}${data.source ? ' from ' + data.source : ''}`,
        }).catch(() => {});
        return data;
    },

    async updateEntry(id, updates) {
        const { data, error } = await supabase
            .from('savings_entries')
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
            subject_type: 'savings_entry',
            subject_id: id,
            subject_label: `Savings entry $${data.amount}`,
        }).catch(() => {});
        return data;
    },

    async deleteEntry(id) {
        const { error } = await supabase
            .from('savings_entries')
            .delete()
            .eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'savings_entry',
            subject_id: id,
            subject_label: 'Savings entry',
        }).catch(() => {});
        return true;
    },

    async listGoals() {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return [];
            const { data, error } = await supabase
                .from('savings_goals')
                .select('*')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            if (error) {
                console.warn('Savings goals query warning:', error);
                return [];
            }

            return (data || []).map(g => {
                const target = Number(g.target_amount) || 0;
                const current = Number(g.current_amount) || 0;
                const percent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
                return {
                    id: g.id,
                    uuid: g.id,
                    name: g.name,
                    target_amount: target,
                    current_amount: current,
                    target_date: g.target_date,
                    color: g.color || 'emerald',
                    icon: g.icon || 'target',
                    percent,
                    is_achieved: current >= target,
                    remaining: Math.max(0, target - current),
                };
            });
        } catch {
            return [];
        }
    },

    async createGoal(goal) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('savings_goals')
            .insert({
                user_id: user.id,
                name: goal.name,
                target_amount: Number(goal.target_amount) || 0,
                current_amount: Number(goal.current_amount) || 0,
                target_date: goal.target_date || null,
                color: goal.color || 'emerald',
                icon: goal.icon || 'target',
            })
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'created',
            subject_type: 'savings_goal',
            subject_id: data.id,
            subject_label: `Goal "${data.name}" ($${data.target_amount})`,
        }).catch(() => {});
        return data;
    },

    async updateGoal(id, updates) {
        const payload = {
            updated_at: new Date().toISOString(),
        };
        if (updates.name !== undefined) payload.name = updates.name;
        if (updates.target_amount !== undefined) payload.target_amount = Number(updates.target_amount) || 0;
        if (updates.current_amount !== undefined) payload.current_amount = Number(updates.current_amount) || 0;
        if (updates.target_date !== undefined) payload.target_date = updates.target_date;
        if (updates.color !== undefined) payload.color = updates.color;
        if (updates.icon !== undefined) payload.icon = updates.icon;

        const { data, error } = await supabase
            .from('savings_goals')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'updated',
            subject_type: 'savings_goal',
            subject_id: id,
            subject_label: `Goal "${data.name}"`,
        }).catch(() => {});
        return data;
    },

    async deleteGoal(id) {
        const { error } = await supabase
            .from('savings_goals')
            .delete()
            .eq('id', id);

        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'savings_goal',
            subject_id: id,
            subject_label: 'Savings goal',
        }).catch(() => {});
        return true;
    },

    async contributeToGoal(id, amount) {
        const { data: goal, error: getErr } = await supabase
            .from('savings_goals')
            .select('*')
            .eq('id', id)
            .single();

        if (getErr) throw getErr;

        const newAmount = (Number(goal.current_amount) || 0) + (Number(amount) || 0);
        return this.updateGoal(id, { current_amount: newAmount });
    },
};
