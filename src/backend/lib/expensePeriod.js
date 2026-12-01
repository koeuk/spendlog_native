export function formatDate(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return formatDate(date) === value ? date : null;
}

export function startOfWeek(date) {
    const result = new Date(date);
    result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
    result.setHours(0, 0, 0, 0);
    return result;
}

export function resolveExpensePeriod(granularity = 'month', anchor = null, now = new Date()) {
    const gran = ['week', 'month', 'year', 'all'].includes(granularity) ? granularity : 'month';
    if (gran === 'all') return { granularity: gran, anchor: 'all', startDate: null, endDate: null, bucket: 'month' };

    let start;
    let end;
    if (gran === 'week') {
        start = startOfWeek(parseDate(anchor) || now);
        end = new Date(start);
        end.setDate(end.getDate() + 6);
    } else if (gran === 'year') {
        const year = typeof anchor === 'string' && /^(?:[1-9]\d{3})$/.test(anchor) ? Number(anchor) : now.getFullYear();
        start = new Date(year, 0, 1);
        end = new Date(year, 11, 31);
    } else {
        start = parseDate(`${anchor}-01`) || new Date(now.getFullYear(), now.getMonth(), 1);
        end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    }
    const startDate = formatDate(start);
    return {
        granularity: gran,
        anchor: gran === 'month' ? startDate.slice(0, 7) : gran === 'year' ? startDate.slice(0, 4) : startDate,
        startDate,
        endDate: formatDate(end),
        bucket: gran === 'year' ? 'month' : 'day',
    };
}

export function elapsedDays(period, firstDate, today = formatDate(new Date())) {
    const start = period.startDate || firstDate;
    const end = period.endDate && period.endDate < today ? period.endDate : today;
    if (!start || start > end) return 0;
    // UTC day numbers avoid daylight-saving changes when counting calendar days.
    return Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
}

export function resolveMonthRange(fromMonth, toMonth) {
    const start = parseDate(`${fromMonth}-01`);
    const lastMonth = parseDate(`${toMonth}-01`);
    if (!start || !lastMonth || fromMonth > toMonth) {
        throw new RangeError('Choose a valid start and end month in chronological order.');
    }
    return {
        granularity: 'range',
        anchor: `${fromMonth}_to_${toMonth}`,
        startDate: formatDate(start),
        endDate: formatDate(new Date(lastMonth.getFullYear(), lastMonth.getMonth() + 1, 0)),
        bucket: 'month',
    };
}
