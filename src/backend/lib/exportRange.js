import { calendar } from '@/backend/lib/calendar';
import { formatDate, parseDate, resolveMonthRange } from '@/backend/lib/expensePeriod';

export function exportRange(mode, values = {}) {
    if (mode === 'current') return null;
    if (mode === 'all') return { startDate: '', endDate: '', anchor: 'all', label: 'All dates' };
    let range;
    if (mode === 'dates') {
        if (!parseDate(values.startDate) || !parseDate(values.endDate) || values.startDate > values.endDate) {
            throw new RangeError('Choose a valid start and end date in chronological order.');
        }
        return {
            startDate: values.startDate, endDate: values.endDate,
            anchor: `${values.startDate}_to_${values.endDate}`,
            label: `${values.startDate} – ${values.endDate}`,
        };
    }
    if (mode === 'month') range = resolveMonthRange(values.month, values.month);
    else if (mode === 'year') range = resolveMonthRange(`${values.year}-01`, `${values.year}-12`);
    else if (mode === 'months') {
        const count = Number(values.monthCount);
        const end = parseDate(`${values.toMonth}-01`);
        if (!Number.isSafeInteger(count) || count < 1 || !end) throw new RangeError('Enter a valid number of months.');
        end.setMonth(end.getMonth() - count + 1);
        range = resolveMonthRange(formatDate(end).slice(0, 7), values.toMonth);
    } else if (mode === 'monthRange') range = resolveMonthRange(values.fromMonth, values.toMonth);
    else throw new RangeError('Choose a valid period.');
    return {
        startDate: range.startDate, endDate: range.endDate, anchor: range.anchor,
        label: range.startDate.slice(0, 7) === range.endDate.slice(0, 7)
            ? calendar.formatMonth(range.startDate.slice(0, 7))
            : `${calendar.formatMonth(range.startDate.slice(0, 7))} – ${calendar.formatMonth(range.endDate.slice(0, 7))}`,
    };
}

export function exportRangeFromFilters({ date = '', startDate = '', endDate = '', month = '', year = '' } = {}) {
    if (date) return exportRange('dates', { startDate: date, endDate: date });
    if (startDate || endDate) return { startDate, endDate, anchor: `${startDate || 'start'}_to_${endDate || 'now'}`, label: `${startDate || '…'} – ${endDate || '…'}` };
    if (month && year) return exportRange('month', { month: `${year}-${String(month).padStart(2, '0')}` });
    if (year) return exportRange('year', { year });
    return exportRange('all');
}
