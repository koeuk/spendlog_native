import { supabase } from '@/backend/lib/supabase';
import { requireUserId } from '@/backend/lib/authUser';
import { calendar } from '@/backend/lib/calendar';
import { formatDate, parseDate, resolveExpensePeriod } from '@/backend/lib/expensePeriod';
import { expenseSummaryService } from './expenseSummary';

const CONFIG_STORAGE_PREFIX = 'spendlog.balance_config.';
const LEGACY_OPENING_STORAGE_PREFIX = 'spendlog.opening_balance.';

function round2(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * 100) / 100;
}

function dayBefore(dateStr) {
    const dt = parseDate(dateStr);
    if (!dt) return null;
    dt.setDate(dt.getDate() - 1);
    return formatDate(dt);
}

export function defaultBalanceStartDate(now = new Date()) {
    const month = calendar?.currentMonth?.() || formatDate(now).slice(0, 7);
    return `${month}-01`;
}

function normalizeConfig(raw, now = new Date()) {
    const fallbackStart = defaultBalanceStartDate(now);
    const amount = round2(raw?.opening_balance ?? 0);
    const startDate = typeof raw?.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.start_date)
        ? raw.start_date
        : fallbackStart;
    const mode = raw?.mode === 'now' ? 'now' : 'month';
    const baselineAt = mode === 'now' && typeof raw?.baseline_at === 'string' && raw.baseline_at
        ? raw.baseline_at
        : null;
    return {
        opening_balance: amount,
        start_date: startDate,
        baseline_at: baselineAt,
        mode,
    };
}

function readLocalConfig(userId, now = new Date()) {
    if (typeof localStorage === 'undefined' || !userId) return null;
    try {
        const raw = localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${userId}`);
        if (raw) {
            return normalizeConfig(JSON.parse(raw), now);
        }
        const legacy = localStorage.getItem(`${LEGACY_OPENING_STORAGE_PREFIX}${userId}`);
        if (legacy !== null && legacy !== '') {
            const parsed = Number(legacy);
            if (Number.isFinite(parsed)) {
                return normalizeConfig({ opening_balance: parsed, mode: 'month' }, now);
            }
        }
    } catch {}
    return null;
}

function writeLocalConfig(userId, config) {
    if (typeof localStorage === 'undefined' || !userId) return;
    try {
        localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${userId}`, JSON.stringify(config));
        localStorage.setItem(`${LEGACY_OPENING_STORAGE_PREFIX}${userId}`, String(config.opening_balance));
    } catch {}
}

async function getSessionUser() {
    try {
        const { data } = await supabase.auth.getSession();
        if (data?.session?.user) return data.session.user;
    } catch {}
    try {
        if (typeof supabase.auth.getUser === 'function') {
            const { data } = await supabase.auth.getUser();
            if (data?.user) return data.user;
        }
    } catch {}
    return null;
}

function isAfterBaseline(dateVal, createdAtVal, startDate, baselineMs) {
    if (!dateVal || dateVal < startDate) return false;
    if (dateVal > startDate) return true;
    if (!baselineMs) return true;
    if (!createdAtVal) return false;
    const rowMs = Date.parse(createdAtVal);
    return Number.isFinite(rowMs) && rowMs >= baselineMs;
}

async function fetchUserIncomes(userId) {
    try {
        const { data, error } = await supabase
            .from('incomes')
            // Include borrowing_id when available without requiring the column
            // on databases that have not applied the receipt migration yet.
            .select('*')
            .eq('user_id', userId);
        if (error || !Array.isArray(data)) return [];
        return data;
    } catch {
        return [];
    }
}

async function fetchUserCashReceipts(userId) {
    const [incomes, borrowingsResult] = await Promise.all([
        fetchUserIncomes(userId),
        supabase.from('borrowings')
            .select('id, amount, borrowed_on, created_at')
            .eq('user_id', userId),
    ]);
    if (borrowingsResult.error) throw borrowingsResult.error;

    // A migrated database already has an income receipt for each borrowing.
    // Add only missing receipts so borrowed cash counts once in either schema.
    const linkedBorrowings = new Set(incomes.map(row => row.borrowing_id).filter(Boolean));
    const missingReceipts = (borrowingsResult.data || [])
        .filter(row => !linkedBorrowings.has(row.id))
        .map(row => ({
            borrowing_id: row.id,
            amount: row.amount,
            received_on: row.borrowed_on,
            created_at: row.created_at,
        }));
    return [...incomes, ...missingReceipts];
}

/**
 * Cash that leaves the wallet without being an expense: loan repayments, and
 * money moved into savings (a withdrawal is negative, so it moves back).
 * Borrowed cash counts as a receipt, so a repayment has to count as a payment
 * or the balance keeps money that was handed back.
 */
async function fetchUserCashPayments(userId) {
    const [repaymentsRes, savingsRes] = await Promise.all([
        supabase.from('borrowing_repayments').select('amount, paid_on, created_at').eq('user_id', userId),
        supabase.from('savings_entries').select('amount, saved_on, created_at').eq('user_id', userId),
    ]);
    if (repaymentsRes.error) throw repaymentsRes.error;
    if (savingsRes.error) throw savingsRes.error;
    return [
        ...(repaymentsRes.data || []).map(row => ({ amount: row.amount, on: row.paid_on, created_at: row.created_at })),
        ...(savingsRes.data || []).map(row => ({ amount: row.amount, on: row.saved_on, created_at: row.created_at })),
    ];
}

async function sumExpensesAfterBaseline(userId, startDate, baselineMs, endDate = null) {
    try {
        let query = supabase
            .from('expenses')
            .select('price, spent_on, created_at')
            .eq('user_id', userId)
            .gte('spent_on', startDate);
        if (endDate) {
            query = query.lte('spent_on', endDate);
        }
        const { data, error } = await query;
        if (error || !Array.isArray(data)) return 0;

        let total = 0;
        for (const row of data) {
            const spentOn = typeof row.spent_on === 'string' ? row.spent_on.slice(0, 10) : '';
            if (isAfterBaseline(spentOn, row.created_at, startDate, baselineMs)) {
                total += Number(row.price) || 0;
            }
        }
        return round2(total);
    } catch {
        return 0;
    }
}

async function getExpenseTotalForSpan(userId, startDate, endDate) {
    if (startDate && endDate && startDate > endDate) return 0;
    const summary = await expenseSummaryService.get(userId, {
        startDate: startDate || null,
        endDate: endDate || null,
        bucket: 'month',
    });
    return round2(summary?.total || 0);
}

export const balanceService = {
    async getBalanceConfig(userId = null, preloadedIncomes = null) {
        const resolvedId = userId || await requireUserId();
        const user = await getSessionUser();
        const metaConfig = user?.user_metadata?.balance_config;
        if (metaConfig && typeof metaConfig === 'object') {
            const normalized = normalizeConfig(metaConfig);
            writeLocalConfig(resolvedId, normalized);
            return normalized;
        }
        const legacyMeta = user?.user_metadata?.opening_balance;
        if (legacyMeta !== undefined && legacyMeta !== null && legacyMeta !== '') {
            const parsed = Number(legacyMeta);
            if (Number.isFinite(parsed)) {
                const normalized = normalizeConfig({ opening_balance: parsed, mode: 'month' });
                writeLocalConfig(resolvedId, normalized);
                return normalized;
            }
        }
        const localCfg = readLocalConfig(resolvedId);
        if (localCfg) return localCfg;

        // First-time default: start counting from the earliest month with logged
        // income (so prior income-less expense months don't drag balance negative,
        // while multi-month income -> spent leftovers carry forward automatically).
        const incomes = Array.isArray(preloadedIncomes)
            ? preloadedIncomes
            : await fetchUserCashReceipts(resolvedId);
        let earliestDate = null;
        for (const row of incomes) {
            const d = typeof row.received_on === 'string' ? row.received_on.slice(0, 10) : '';
            if (d && (!earliestDate || d < earliestDate)) {
                earliestDate = d;
            }
        }
        const autoStart = earliestDate ? `${earliestDate.slice(0, 7)}-01` : defaultBalanceStartDate();
        return normalizeConfig({ opening_balance: 0, mode: 'month', start_date: autoStart });
    },

    async getOpeningBalance(userId = null) {
        const config = await this.getBalanceConfig(userId);
        return config.opening_balance;
    },

    async setBalanceConfig({ opening_balance, mode = 'now', start_date = null } = {}) {
        const userId = await requireUserId();
        const now = new Date();
        const todayStr = formatDate(now);
        const resolvedMode = mode === 'month' ? 'month' : 'now';
        const resolvedStart = resolvedMode === 'now'
            ? (start_date || todayStr)
            : (start_date || defaultBalanceStartDate(now));

        const config = normalizeConfig({
            opening_balance,
            mode: resolvedMode,
            start_date: resolvedStart,
            baseline_at: resolvedMode === 'now' ? now.toISOString() : null,
        }, now);

        writeLocalConfig(userId, config);

        if (typeof supabase.auth.updateUser === 'function') {
            try {
                const { error } = await supabase.auth.updateUser({
                    data: {
                        opening_balance: config.opening_balance,
                        balance_config: config,
                    },
                });
                if (error) {
                    console.warn('Could not sync balance config to user metadata:', error);
                }
            } catch (err) {
                console.warn('Failed to update balance config metadata:', err);
            }
        }

        return config;
    },

    async setOpeningBalance(amountUsd, options = {}) {
        const config = await this.setBalanceConfig({
            opening_balance: amountUsd,
            mode: options.mode || 'now',
            start_date: options.start_date || null,
        });
        return config.opening_balance;
    },

    async getPeriodBalance({ period = 'month', at = null, userId = null, preloadedPeriodSpent = null } = {}) {
        const resolvedUserId = userId || await requireUserId();
        const range = resolveExpensePeriod(period, at);

        const [incomesRows, paymentRows, periodReportSpent] = await Promise.all([
            fetchUserCashReceipts(resolvedUserId),
            fetchUserCashPayments(resolvedUserId),
            preloadedPeriodSpent !== null
                ? Promise.resolve(round2(preloadedPeriodSpent))
                : getExpenseTotalForSpan(resolvedUserId, range.startDate, range.endDate),
        ]);
        const config = await this.getBalanceConfig(resolvedUserId, incomesRows);
        const baselineMs = config.baseline_at ? Date.parse(config.baseline_at) : 0;

        let reportPeriodIncome = 0;
        let allTrackedIncome = 0;
        let trackedPriorIncome = 0;
        let trackedPeriodIncome = 0;

        const priorEnd = range.startDate ? dayBefore(range.startDate) : null;
        // The current balance is cash on hand today: a row dated ahead (income
        // logged early, a typo in the year) has not happened yet.
        const todayStr = formatDate(new Date());

        for (const row of incomesRows) {
            const amount = Number(row.amount) || 0;
            const d = typeof row.received_on === 'string' ? row.received_on.slice(0, 10) : '';
            if (!d) continue;

            if ((!range.startDate || d >= range.startDate) && (!range.endDate || d <= range.endDate)) {
                reportPeriodIncome += amount;
            }

            if (isAfterBaseline(d, row.created_at, config.start_date, baselineMs)) {
                if (d <= todayStr) allTrackedIncome += amount;
                if (range.startDate && d < range.startDate) {
                    trackedPriorIncome += amount;
                } else if ((!range.startDate || d >= range.startDate) && (!range.endDate || d <= range.endDate)) {
                    trackedPeriodIncome += amount;
                }
            }
        }

        let reportPeriodPaid = 0;
        let allTrackedPaid = 0;
        let trackedPriorPaid = 0;
        let trackedPeriodPaid = 0;

        for (const row of paymentRows) {
            const amount = Number(row.amount) || 0;
            const d = typeof row.on === 'string' ? row.on.slice(0, 10) : '';
            if (!d) continue;
            const inPeriod = (!range.startDate || d >= range.startDate) && (!range.endDate || d <= range.endDate);
            if (inPeriod) reportPeriodPaid += amount;
            if (isAfterBaseline(d, row.created_at, config.start_date, baselineMs)) {
                if (d <= todayStr) allTrackedPaid += amount;
                if (range.startDate && d < range.startDate) trackedPriorPaid += amount;
                else if (inPeriod) trackedPeriodPaid += amount;
            }
        }

        let allTrackedSpent = 0;
        let trackedPriorSpent = 0;
        let trackedPeriodSpent = 0;

        if (config.mode === 'now') {
            allTrackedSpent = await sumExpensesAfterBaseline(resolvedUserId, config.start_date, baselineMs, todayStr);
            if (range.startDate && priorEnd && priorEnd >= config.start_date) {
                trackedPriorSpent = await sumExpensesAfterBaseline(resolvedUserId, config.start_date, baselineMs, priorEnd);
            }
            if (!range.endDate || range.endDate >= config.start_date) {
                const endBound = range.endDate || null;
                const upToEnd = await sumExpensesAfterBaseline(resolvedUserId, config.start_date, baselineMs, endBound);
                trackedPeriodSpent = Math.max(0, round2(upToEnd - trackedPriorSpent));
            }
        } else {
            const canSkipMonthQuery =
                range.startDate === config.start_date &&
                preloadedPeriodSpent !== null;

            const [allSpentRes, priorSpentRes, activePeriodSpentRes] = await Promise.all([
                getExpenseTotalForSpan(resolvedUserId, config.start_date, todayStr),
                priorEnd && priorEnd >= config.start_date
                    ? getExpenseTotalForSpan(resolvedUserId, config.start_date, priorEnd)
                    : Promise.resolve(0),
                canSkipMonthQuery
                    ? Promise.resolve(periodReportSpent)
                    : (!range.endDate || range.endDate >= config.start_date)
                        ? getExpenseTotalForSpan(
                            resolvedUserId,
                            range.startDate && range.startDate > config.start_date ? range.startDate : config.start_date,
                            range.endDate,
                        )
                        : Promise.resolve(0),
            ]);

            allTrackedSpent = allSpentRes;
            trackedPriorSpent = priorSpentRes;
            trackedPeriodSpent = activePeriodSpentRes;
        }

        const currentBalance = round2(config.opening_balance + allTrackedIncome - allTrackedSpent - allTrackedPaid);
        const periodBeforeStart = Boolean(range.endDate && range.endDate < config.start_date);
        const carryover = periodBeforeStart
            ? 0
            : round2(config.opening_balance + trackedPriorIncome - trackedPriorSpent - trackedPriorPaid);
        const periodIncomeForBalance = periodBeforeStart ? reportPeriodIncome : trackedPeriodIncome;
        const periodSpentForBalance = periodBeforeStart ? periodReportSpent : trackedPeriodSpent;
        const closingBalance = periodBeforeStart
            ? round2(reportPeriodIncome - periodReportSpent - reportPeriodPaid)
            : round2(carryover + trackedPeriodIncome - trackedPeriodSpent - trackedPeriodPaid);

        return {
            mode: config.mode,
            start_date: config.start_date,
            baseline_at: config.baseline_at,
            opening_balance: config.opening_balance,
            carryover,
            prior_income: round2(trackedPriorIncome),
            prior_spent: round2(trackedPriorSpent),
            period_income: round2(reportPeriodIncome),
            period_spent: round2(periodReportSpent),
            tracked_period_income: round2(periodIncomeForBalance),
            tracked_period_spent: round2(periodSpentForBalance),
            closing_balance: closingBalance,
            current_balance: currentBalance,
            total_income: round2(allTrackedIncome),
            total_spent: round2(allTrackedSpent),
            period_paid: round2(reportPeriodPaid),
            total_paid: round2(allTrackedPaid),
        };
    },
};
