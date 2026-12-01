import { supabase } from '@/backend/lib/supabase';
import { activityService } from './activity';

import { lenderTypesService, lenderTypeLabel, lenderTypeStyle } from './lenderTypes';
export { LENDER_TYPE_LABELS } from './lenderTypes';

export const borrowingsService = {
    async list({ lenderTypes = null } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('borrowings')
            .select(`
                id,
                lender,
                lender_type,
                amount,
                borrowed_on,
                due_on,
                note,
                repayments:borrowing_repayments(amount)
            `)
            .eq('user_id', user.id)
            .order('borrowed_on', { ascending: false });

        if (error) throw error;

        lenderTypes ||= await lenderTypesService.list({ includeDeleted: true });
        return (data || []).map(b => {
            const amount = Number(b.amount || 0);
            const totalRepaid = (b.repayments || []).reduce((acc, r) => acc + Number(r.amount || 0), 0);
            const remaining = Math.max(0, amount - totalRepaid);
            const todayStr = new Date().toISOString().split('T')[0];
            const isSettled = remaining <= 0;
            const in7Days = new Date();
            in7Days.setDate(in7Days.getDate() + 7);
            const in7DaysStr = in7Days.toISOString().split('T')[0];
            const isOverdue = !isSettled && Boolean(b.due_on) && b.due_on < todayStr;
            const isDueSoon = !isSettled && Boolean(b.due_on) && b.due_on >= todayStr && b.due_on <= in7DaysStr;

            let daysDiff = null;
            if (b.due_on) {
                const dueTime = new Date(b.due_on).getTime();
                const todayTime = new Date(todayStr).getTime();
                daysDiff = Math.round((dueTime - todayTime) / (1000 * 60 * 60 * 24));
            }

            return {
                id: b.id,
                uuid: b.id,
                lender: b.lender,
                lender_type: b.lender_type,
                lender_type_label: lenderTypeLabel(b.lender_type, lenderTypes),
                lender_type_style: lenderTypeStyle(b.lender_type, lenderTypes),
                amount,
                repaid: totalRepaid,
                remaining,
                percent: amount > 0 ? Math.min(100, Math.round((totalRepaid / amount) * 100)) : 0,
                borrowed_on: b.borrowed_on,
                due_on: b.due_on,
                note: b.note,
                is_settled: isSettled,
                settled: isSettled,
                overdue: isOverdue,
                due_soon: isDueSoon,
                days_diff: daysDiff,
            };
        });
    },

    computeSummary(allItems) {
        const todayStr = new Date().toISOString().split('T')[0];

        let totalBorrowed = 0;
        let totalRepaid = 0;
        let totalOutstanding = 0;
        let openCount = 0;
        let settledCount = 0;
        let overdueCount = 0;
        let dueSoonCount = 0;

        const byTypeMap = Object.create(null);

        for (const item of allItems) {
            totalBorrowed += item.amount;
            totalRepaid += item.repaid;
            if (item.remaining > 0) {
                totalOutstanding += item.remaining;
                openCount++;
                if (item.overdue) {
                    overdueCount++;
                } else if (item.due_soon) {
                    dueSoonCount++;
                }

                const lt = item.lender_type || 'other';
                if (!byTypeMap[lt]) {
                    byTypeMap[lt] = {
                        lender_type: lt,
                        label: item.lender_type_label || lenderTypeLabel(lt),
                        lender_type_style: item.lender_type_style,
                        count: 0,
                        outstanding: 0,
                    };
                }
                byTypeMap[lt].count++;
                byTypeMap[lt].outstanding += item.remaining;
            } else {
                settledCount++;
            }
        }

        return {
            borrowed: totalBorrowed,
            repaid: totalRepaid,
            outstanding: totalOutstanding,
            open_count: openCount,
            settled_count: settledCount,
            overdue_count: overdueCount,
            due_soon_count: dueSoonCount,
            by_lender_type: Object.values(byTypeMap),
        };
    },

    async summary() {
        try {
            const { data, error } = await supabase.rpc('borrowings_summary');
            if (!error && data) {
                const lenderTypes = await lenderTypesService.list({ includeDeleted: true });
                return {
                    borrowed: Number(data.borrowed || data.total_borrowed || 0),
                    repaid: Number(data.repaid || data.total_repaid || 0),
                    outstanding: Number(data.outstanding || data.total_outstanding || 0),
                    open_count: Number(data.open_count || 0),
                    settled_count: Number(data.settled_count || 0),
                    overdue_count: Number(data.overdue_count || 0),
                    by_lender_type: (data.by_lender_type || []).map(item => ({
                        ...item,
                        label: lenderTypeLabel(item.lender_type, lenderTypes),
                        lender_type_style: lenderTypeStyle(item.lender_type, lenderTypes),
                    })),
                };
            }
        } catch {
            // fallback handled by computeSummary
        }

        const allItems = await this.list();
        return this.computeSummary(allItems);
    },

    async getBorrowingsIndex({ status = 'all', search = '', lenderType = '', page = 1, perPage = 25 } = {}) {
        const lenderTypes = await lenderTypesService.list({ includeDeleted: true });
        const allItems = await this.list({ lenderTypes });
        const summary = this.computeSummary(allItems);

        // Filter list
        let filtered = allItems;
        if (status === 'open') {
            filtered = filtered.filter(b => !b.is_settled);
        } else if (status === 'settled') {
            filtered = filtered.filter(b => b.is_settled);
        } else if (status === 'due_soon') {
            filtered = filtered.filter(b => b.due_soon);
        } else if (status === 'overdue') {
            filtered = filtered.filter(b => b.overdue);
        }

        if (search) {
            const s = search.toLowerCase();
            filtered = filtered.filter(b => (b.lender || '').toLowerCase().includes(s));
        }

        if (lenderType) {
            filtered = filtered.filter(b => b.lender_type === lenderType);
        }

        const total = filtered.length;
        const from = (page - 1) * perPage;
        const pagedData = filtered.slice(from, from + perPage);

        return {
            borrowings: pagedData,
            summary,
            pagination: {
                total,
                per_page: perPage,
                current_page: page,
                last_page: Math.max(1, Math.ceil(total / perPage)),
                from: total > 0 ? from + 1 : 0,
                to: Math.min(from + perPage, total),
            },
            lender_types: lenderTypes.filter(type => !type.deleted),
        };
    },

    async lenders() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return [];
        const { data, error } = await supabase
            .from('borrowings')
            .select('lender')
            .eq('user_id', user.id);
        if (error) throw error;
        const counts = {};
        for (const row of data || []) {
            if (row.lender) counts[row.lender] = (counts[row.lender] || 0) + 1;
        }
        return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    },

    async getById(id) {
        const { data, error } = await supabase
            .from('borrowings')
            .select(`
                *,
                repayments:borrowing_repayments(*)
            `)
            .eq('id', id)
            .single();

        if (error) throw error;

        const amount = Number(data.amount || 0);
        const sortedRepayments = (data.repayments || [])
            .sort((a, b) => new Date(b.paid_on) - new Date(a.paid_on))
            .map(r => ({
                id: r.id,
                uuid: r.id,
                amount: Number(r.amount),
                paid_on: r.paid_on,
                note: r.note,
            }));

        const totalRepaid = sortedRepayments.reduce((acc, r) => acc + r.amount, 0);

        return {
            id: data.id,
            uuid: data.id,
            lender: data.lender,
            lender_type: data.lender_type,
            amount,
            repaid: totalRepaid,
            remaining: Math.max(0, amount - totalRepaid),
            borrowed_on: data.borrowed_on,
            due_on: data.due_on,
            note: data.note,
            repayments: sortedRepayments,
        };
    },

    async create(borrowing) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('borrowings')
            .insert({
                user_id: user.id,
                lender: borrowing.lender,
                lender_type: borrowing.lender_type || 'other',
                amount: borrowing.amount,
                borrowed_on: borrowing.borrowed_on,
                due_on: borrowing.due_on || null,
                note: borrowing.note || null,
            })
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'created',
            subject_type: 'borrowing',
            subject_id: data.id,
            subject_label: `${data.lender} ($${data.amount})`,
        }).catch(() => {});
        return data;
    },

    async update(id, updates) {
        const { data, error } = await supabase
            .from('borrowings')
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
            subject_type: 'borrowing',
            subject_id: id,
            subject_label: `${data.lender} ($${data.amount})`,
        }).catch(() => {});
        return data;
    },

    async delete(id) {
        const { error } = await supabase
            .from('borrowings')
            .delete()
            .eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'borrowing',
            subject_id: id,
            subject_label: 'Borrowing',
        }).catch(() => {});
        return true;
    },

    async createRepayment(borrowingId, repayment) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('borrowing_repayments')
            .insert({
                user_id: user.id,
                borrowing_id: borrowingId,
                amount: repayment.amount,
                paid_on: repayment.paid_on,
                note: repayment.note || null,
            })
            .select()
            .single();

        if (error) throw error;
        const lenderSuffix = repayment.lender ? ` to ${repayment.lender}` : '';
        activityService.log({
            action: 'created',
            subject_type: 'borrowing_repayment',
            subject_id: data.id,
            subject_label: `Repayment $${data.amount}${lenderSuffix}`,
        }).catch(() => {});
        return data;
    },

    async deleteRepayment(repaymentId) {
        const { error } = await supabase
            .from('borrowing_repayments')
            .delete()
            .eq('id', repaymentId);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'borrowing_repayment',
            subject_id: repaymentId,
            subject_label: 'Repayment',
        }).catch(() => {});
        return true;
    },
};
