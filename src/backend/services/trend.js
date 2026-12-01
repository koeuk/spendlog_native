import { expenseSummaryService } from './expenseSummary';
import { formatDate, parseDate, resolveExpensePeriod, startOfWeek } from '@/backend/lib/expensePeriod';

const padZero = n => String(n).padStart(2, '0');

export const trendService = {
    async getTrend(userId, granularity = 'month', anchor = null, summary = null) {
        const period = resolveExpensePeriod(granularity, anchor);
        const totals = summary || await expenseSummaryService.get(userId, period);
        return this.fromSummary(period, totals);
    },

    fromSummary(period, summary, now = new Date()) {
        const today = formatDate(now);
        const currentMonth = today.slice(0, 7);
        const { granularity, anchor } = period;
        const totals = new Map(summary.buckets.map(b => [b.key, Number(b.total)]));
        const monthly = period.bucket === 'month';
        const buckets = [];
        let label;
        let start;
        let end;

        if (granularity === 'all') {
            label = 'All time';
            start = parseDate(summary.first_date) || new Date(now.getFullYear(), 0, 1);
            start = new Date(start.getFullYear(), start.getMonth(), 1);
            const lastKey = summary.buckets.at(-1)?.key;
            end = lastKey && lastKey > currentMonth ? parseDate(`${lastKey}-01`) : now;
        } else {
            start = parseDate(period.startDate);
            end = parseDate(period.endDate);
            label = granularity === 'range'
                ? `${start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`
                : granularity === 'month'
                ? start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                : granularity === 'year'
                    ? anchor
                    : `${start.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}`;
        }

        for (const date = new Date(start); date <= end;) {
            const key = monthly ? formatDate(date).slice(0, 7) : formatDate(date);
            const current = monthly ? currentMonth : today;
            buckets.push({
                key,
                label: monthly
                    ? date.toLocaleDateString('en-US', { month: 'short' })
                    : granularity === 'week'
                        ? date.toLocaleDateString('en-US', { weekday: 'narrow' })
                        : (date.getDate() === 1 || date.getDate() % 5 === 0) ? String(date.getDate()) : '',
                caption: date.toLocaleDateString('en-US', monthly
                    ? { month: 'long', year: 'numeric' }
                    : { weekday: 'short', day: 'numeric', month: 'short' }),
                value: Math.round((totals.get(key) || 0) * 100) / 100,
                is_current: key === current,
                is_future: key > current,
            });
            if (monthly) date.setMonth(date.getMonth() + 1);
            else date.setDate(date.getDate() + 1);
        }

        return {
            granularity,
            anchor,
            options: this.generateOptions(granularity, now),
            series: { label, total: Number(summary.total), buckets },
        };
    },

    generateOptions(granularity, now) {
        const options = [];
        if (granularity === 'all') {
            return [{ value: 'all', label: 'All time' }];
        }

        if (granularity === 'month') {
            for (let i = 0; i < 24; i++) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                const val = `${d.getFullYear()}-${padZero(d.getMonth() + 1)}`;
                const lbl = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
                options.push({ value: val, label: lbl });
            }
        } else if (granularity === 'week') {
            const currentMonday = startOfWeek(now);
            for (let i = 0; i < 12; i++) {
                const mon = new Date(currentMonday);
                mon.setDate(mon.getDate() - i * 7);
                const sun = new Date(mon);
                sun.setDate(sun.getDate() + 6);

                const val = formatDate(mon);
                const lbl = `${mon.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} – ${sun.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}`;
                options.push({ value: val, label: lbl });
            }
        } else if (granularity === 'year') {
            const yr = now.getFullYear();
            for (let i = 0; i < 8; i++) {
                const y = String(yr - i);
                options.push({ value: y, label: y });
            }
        }

        return options;
    },

};
