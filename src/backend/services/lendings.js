import { supabase } from '@/backend/lib/supabase';
import { activityService } from './activity';

const DAY_MS = 24 * 60 * 60 * 1000;

function localDateString(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDays(dateStr, days) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return localDateString(new Date(y, m - 1, d + days));
}

function daysBetween(fromStr, toStr) {
    const [fy, fm, fd] = fromStr.split('-').map(Number);
    const [ty, tm, td] = toStr.split('-').map(Number);
    return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Turn a raw lendings row (with repayments) into a display-ready loan. */
export function decorateLending(row, today = localDateString()) {
    const amount = Number(row.amount || 0);
    const repaid = round2((row.repayments || []).reduce((acc, r) => acc + Number(r.amount || 0), 0));
    const remaining = Math.max(0, round2(amount - repaid));
    const settled = remaining <= 0;
    const soon = addDays(today, 7);
    const overdue = !settled && Boolean(row.due_on) && row.due_on < today;
    const dueSoon = !settled && Boolean(row.due_on) && row.due_on >= today && row.due_on <= soon;

    return {
        id: row.id,
        uuid: row.id,
        borrower: row.borrower,
        amount,
        repaid,
        remaining,
        percent: amount > 0 ? Math.min(100, Math.round((repaid / amount) * 100)) : 0,
        lent_on: row.lent_on,
        due_on: row.due_on,
        note: row.note,
        settled,
        is_settled: settled,
        overdue,
        due_soon: dueSoon,
        days_diff: row.due_on ? daysBetween(today, row.due_on) : null,
    };
}

/** Totals across every loan: how much is still owed to me, by how many people. */
export function computeLendingSummary(items) {
    let lent = 0;
    let repaid = 0;
    let owed = 0;
    let openCount = 0;
    let settledCount = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;
    let overdueAmount = 0;
    const people = new Set();

    for (const item of items) {
        lent += item.amount;
        repaid += item.repaid;
        if (item.remaining > 0) {
            owed += item.remaining;
            openCount++;
            people.add(personKey(item.borrower));
            if (item.overdue) {
                overdueCount++;
                overdueAmount += item.remaining;
            } else if (item.due_soon) {
                dueSoonCount++;
            }
        } else {
            settledCount++;
        }
    }

    return {
        lent: round2(lent),
        repaid: round2(repaid),
        owed: round2(owed),
        overdue_amount: round2(overdueAmount),
        people_count: people.size,
        open_count: openCount,
        settled_count: settledCount,
        overdue_count: overdueCount,
        due_soon_count: dueSoonCount,
    };
}

function personKey(name) {
    return String(name || '').trim().toLowerCase();
}

/**
 * Group loans by person, so the list reads "who owes me what".
 * People who still owe come first (largest amount first); fully paid people last.
 */
export function groupLendingsByPerson(items) {
    const map = new Map();
    for (const item of items) {
        const key = personKey(item.borrower);
        if (!map.has(key)) {
            map.set(key, {
                key,
                name: item.borrower,
                lent: 0,
                repaid: 0,
                owed: 0,
                open_count: 0,
                overdue: false,
                due_soon: false,
                next_due_on: null,
                next_days_diff: null,
                loans: [],
            });
        }
        const person = map.get(key);
        person.lent = round2(person.lent + item.amount);
        person.repaid = round2(person.repaid + item.repaid);
        person.owed = round2(person.owed + item.remaining);
        person.loans.push(item);
        if (item.remaining > 0) {
            person.open_count++;
            person.overdue ||= item.overdue;
            person.due_soon ||= item.due_soon;
            if (item.due_on && (!person.next_due_on || item.due_on < person.next_due_on)) {
                person.next_due_on = item.due_on;
                person.next_days_diff = item.days_diff;
            }
        }
    }

    const people = [...map.values()];
    for (const person of people) {
        person.settled = person.owed <= 0;
        person.percent = person.lent > 0 ? Math.min(100, Math.round((person.repaid / person.lent) * 100)) : 0;
        person.loans.sort((a, b) => Number(a.settled) - Number(b.settled) || String(b.lent_on).localeCompare(String(a.lent_on)));
    }

    return people.sort((a, b) =>
        Number(a.settled) - Number(b.settled)
        || Number(b.overdue) - Number(a.overdue)
        || b.owed - a.owed
        || a.name.localeCompare(b.name));
}

export const lendingsService = {
    async list() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('lendings')
            .select('id, borrower, amount, lent_on, due_on, note, repayments:lending_repayments(amount)')
            .eq('user_id', user.id)
            .order('lent_on', { ascending: false });

        if (error) throw error;
        const today = localDateString();
        return (data || []).map(row => decorateLending(row, today));
    },

    computeSummary: computeLendingSummary,

    async summary() {
        return computeLendingSummary(await this.list());
    },

    async getLendingsIndex({ status = 'open', search = '' } = {}) {
        const items = await this.list();
        const summary = computeLendingSummary(items);

        let filtered = items;
        if (status === 'open') filtered = filtered.filter(l => !l.settled);
        else if (status === 'settled') filtered = filtered.filter(l => l.settled);
        else if (status === 'overdue') filtered = filtered.filter(l => l.overdue);
        else if (status === 'due_soon') filtered = filtered.filter(l => l.due_soon);

        if (search) {
            const s = search.trim().toLowerCase();
            filtered = filtered.filter(l => (l.borrower || '').toLowerCase().includes(s));
        }

        return {
            summary,
            people: groupLendingsByPerson(filtered),
            total_loans: items.length,
        };
    },

    async borrowers() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return [];
        const { data, error } = await supabase
            .from('lendings')
            .select('borrower')
            .eq('user_id', user.id);
        if (error) throw error;
        const counts = {};
        for (const row of data || []) {
            if (row.borrower) counts[row.borrower] = (counts[row.borrower] || 0) + 1;
        }
        return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    },

    async getById(id) {
        const { data, error } = await supabase
            .from('lendings')
            .select('*, repayments:lending_repayments(*)')
            .eq('id', id)
            .single();

        if (error) throw error;

        const repayments = (data.repayments || [])
            .map(r => ({ id: r.id, uuid: r.id, amount: Number(r.amount), paid_on: r.paid_on, note: r.note }))
            .sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)));

        return { ...decorateLending({ ...data, repayments }), repayments };
    },

    async create(lending) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('lendings')
            .insert({
                user_id: user.id,
                borrower: String(lending.borrower || '').trim(),
                amount: lending.amount,
                lent_on: lending.lent_on,
                due_on: lending.due_on || null,
                note: lending.note || null,
            })
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'created',
            subject_type: 'lending',
            subject_id: data.id,
            subject_label: `${data.borrower} ($${data.amount})`,
        }).catch(() => {});
        return data;
    },

    async update(id, updates) {
        const payload = { updated_at: new Date().toISOString() };
        if ('borrower' in updates) payload.borrower = String(updates.borrower || '').trim();
        if ('amount' in updates) payload.amount = updates.amount;
        if ('lent_on' in updates) payload.lent_on = updates.lent_on;
        if ('due_on' in updates) payload.due_on = updates.due_on || null;
        if ('note' in updates) payload.note = updates.note || null;

        const { data, error } = await supabase
            .from('lendings')
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        activityService.log({
            action: 'updated',
            subject_type: 'lending',
            subject_id: id,
            subject_label: `${data.borrower} ($${data.amount})`,
        }).catch(() => {});
        return data;
    },

    async delete(id) {
        const { error } = await supabase.from('lendings').delete().eq('id', id);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'lending',
            subject_id: id,
            subject_label: 'Lending',
        }).catch(() => {});
        return true;
    },

    async createRepayment(lendingId, repayment) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('lending_repayments')
            .insert({
                user_id: user.id,
                lending_id: lendingId,
                amount: repayment.amount,
                paid_on: repayment.paid_on,
                note: repayment.note || null,
            })
            .select()
            .single();

        if (error) throw error;
        const fromSuffix = repayment.borrower ? ` from ${repayment.borrower}` : '';
        activityService.log({
            action: 'created',
            subject_type: 'lending_repayment',
            subject_id: data.id,
            subject_label: `Paid back $${data.amount}${fromSuffix}`,
        }).catch(() => {});
        return data;
    },

    async deleteRepayment(repaymentId) {
        const { error } = await supabase.from('lending_repayments').delete().eq('id', repaymentId);
        if (error) throw error;
        activityService.log({
            action: 'deleted',
            subject_type: 'lending_repayment',
            subject_id: repaymentId,
            subject_label: 'Paid back',
        }).catch(() => {});
        return true;
    },
};
