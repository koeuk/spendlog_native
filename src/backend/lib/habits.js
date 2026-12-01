export const WEEKDAYS = [
    { value: 1, short: 'Mon', initial: 'M' },
    { value: 2, short: 'Tue', initial: 'T' },
    { value: 3, short: 'Wed', initial: 'W' },
    { value: 4, short: 'Thu', initial: 'T' },
    { value: 5, short: 'Fri', initial: 'F' },
    { value: 6, short: 'Sat', initial: 'S' },
    { value: 7, short: 'Sun', initial: 'S' },
];

export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

export function toLocalDateStr(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function toUtcMs(dateStr) {
    const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms) {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function addDays(dateStr, delta) {
    return fromUtcMs(toUtcMs(dateStr) + delta * 86_400_000);
}

export function diffDays(fromDateStr, toDateStr) {
    return Math.round((toUtcMs(toDateStr) - toUtcMs(fromDateStr)) / 86_400_000);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(dateStr) {
    const day = new Date(toUtcMs(dateStr)).getUTCDay();
    return day === 0 ? 7 : day;
}

export function isoWeekStart(dateStr) {
    return addDays(dateStr, -(isoWeekday(dateStr) - 1));
}

export function normalizeTargetDays(days) {
    if (!Array.isArray(days) || !days.length) return [...ALL_DAYS];
    const clean = [...new Set(days.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))];
    clean.sort((a, b) => a - b);
    return clean.length ? clean : [...ALL_DAYS];
}

export function isHabitCompletedLog(log, habit) {
    if (!log) return false;
    if (log.completed === true) return true;
    if (habit?.target_type === 'measurable') {
        return Number(log.value || 0) >= Number(habit?.target_value || 1);
    }
    return Number(log.value || 0) > 0;
}

export function isScheduledOnDate(habit, dateStr) {
    const freq = habit?.frequency || 'daily';
    if (freq === 'daily' || freq === 'weekly') return true;
    const days = normalizeTargetDays(habit?.target_days);
    return days.includes(isoWeekday(dateStr));
}

/** '06:30' / '06:30:00' -> '6:30 AM'; empty or invalid -> ''. */
export function formatReminderTime(value) {
    const match = String(value || '').match(/^([01]\d|2[0-3]):([0-5]\d)/);
    if (!match) return '';
    const h = Number(match[1]);
    return `${((h + 11) % 12) + 1}:${match[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

export function formatHabitSchedule(habit, t = (s) => s) {
    const freq = habit?.frequency || 'daily';
    if (freq === 'daily') return t('Every day');
    if (freq === 'weekly') return t('Weekly');
    const days = normalizeTargetDays(habit?.target_days);
    if (days.length === 7) return t('Every day');
    if (days.length === 5 && days.join(',') === '1,2,3,4,5') return t('Weekdays');
    if (days.length === 2 && days.join(',') === '6,7') return t('Weekends');
    return days.map((d) => t(WEEKDAYS[d - 1].short)).join(', ');
}

export function getRollingDays(endDateStr, count = 7, todayStr = toLocalDateStr()) {
    const items = [];
    for (let i = count - 1; i >= 0; i--) {
        const date = addDays(endDateStr, -i);
        const weekday = isoWeekday(date);
        items.push({
            date,
            weekday,
            initial: WEEKDAYS[weekday - 1].initial,
            short: WEEKDAYS[weekday - 1].short,
            dayNumber: Number(date.slice(8, 10)),
            isToday: date === todayStr,
            isFuture: date > todayStr,
        });
    }
    return items;
}

export function calculateHabitStats(habit, logs = [], referenceDate = toLocalDateStr()) {
    const logsByDate = new Map();
    const completedSet = new Set();

    for (const log of logs || []) {
        const key = String(log.logged_on || '').slice(0, 10);
        if (!key) continue;
        logsByDate.set(key, log);
        if (isHabitCompletedLog(log, habit)) {
            completedSet.add(key);
        }
    }

    const totalCompleted = completedSet.size;
    const doneToday = completedSet.has(referenceDate);
    const freq = habit?.frequency || 'daily';

    if (freq === 'weekly') {
        const weekSet = new Set([...completedSet].map((d) => isoWeekStart(d)));
        const currentWeek = isoWeekStart(referenceDate);
        const completedInCurrentWeek = weekSet.has(currentWeek);

        let currentStreak = 0;
        let cursor = completedInCurrentWeek ? currentWeek : addDays(currentWeek, -7);
        while (weekSet.has(cursor)) {
            currentStreak++;
            cursor = addDays(cursor, -7);
        }

        const sortedWeeks = [...weekSet].sort();
        let bestStreak = 0;
        let run = 0;
        let prevWeek = null;
        for (const w of sortedWeeks) {
            if (prevWeek && diffDays(prevWeek, w) === 7) {
                run++;
            } else {
                run = 1;
            }
            if (run > bestStreak) bestStreak = run;
            prevWeek = w;
        }

        const createdKey = habit?.created_at ? toLocalDateStr(new Date(habit.created_at)) : null;
        const earliestWeek = createdKey && createdKey <= referenceDate ? isoWeekStart(createdKey) : addDays(currentWeek, -21);
        const startWeek = earliestWeek > addDays(currentWeek, -21) ? earliestWeek : addDays(currentWeek, -21);
        let scheduledWeeks = 0;
        let doneWeeks = 0;
        for (let w = startWeek; w <= currentWeek; w = addDays(w, 7)) {
            scheduledWeeks++;
            if (weekSet.has(w)) doneWeeks++;
        }
        const completionRate30 = scheduledWeeks > 0 ? Math.round((doneWeeks / scheduledWeeks) * 100) : 0;

        return {
            currentStreak,
            bestStreak,
            totalCompleted,
            completionRate30,
            doneToday,
            completedInCurrentWeek,
            logsByDate,
            completedSet,
        };
    }

    let currentStreak = 0;
    let cursor = referenceDate;
    for (let i = 0; i < 730; i++) {
        if (completedSet.has(cursor)) {
            currentStreak++;
        } else if (cursor !== referenceDate && isScheduledOnDate(habit, cursor)) {
            break;
        }
        cursor = addDays(cursor, -1);
    }

    // Best streak across history up to referenceDate
    const sortedDates = [...completedSet].filter((d) => d <= referenceDate).sort();
    let bestStreak = 0;
    if (sortedDates.length > 0) {
        let run = 0;
        const firstDate = sortedDates[0];
        const span = Math.min(730, diffDays(firstDate, referenceDate) + 1);
        const scanStart = addDays(referenceDate, -(span - 1));
        for (let d = scanStart; d <= referenceDate; d = addDays(d, 1)) {
            if (completedSet.has(d)) {
                run++;
                if (run > bestStreak) bestStreak = run;
            } else if (isScheduledOnDate(habit, d) && d !== referenceDate) {
                run = 0;
            }
        }
    }

    // 30-day completion rate (from creation date if newer than 30 days)
    const windowMin = addDays(referenceDate, -29);
    const createdKey = habit?.created_at ? toLocalDateStr(new Date(habit.created_at)) : null;
    const windowStart = createdKey && createdKey <= referenceDate && createdKey > windowMin ? createdKey : windowMin;
    let scheduledCount = 0;
    let doneCount = 0;
    for (let d = windowStart; d <= referenceDate; d = addDays(d, 1)) {
        if (isScheduledOnDate(habit, d)) {
            scheduledCount++;
            if (completedSet.has(d)) doneCount++;
        }
    }
    const completionRate30 = scheduledCount > 0 ? Math.round((doneCount / scheduledCount) * 100) : 0;

    return {
        currentStreak,
        bestStreak: Math.max(bestStreak, currentStreak),
        totalCompleted,
        completionRate30,
        doneToday,
        completedInCurrentWeek: false,
        logsByDate,
        completedSet,
    };
}

export function buildMonthCalendar(year, monthIndex, habit, logsByDate = new Map(), todayStr = toLocalDateStr()) {
    const firstDayStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
    const firstWeekday = isoWeekday(firstDayStr); // 1 = Mon .. 7 = Sun
    const gridStart = addDays(firstDayStr, -(firstWeekday - 1));

    const nextMonthYear = monthIndex === 11 ? year + 1 : year;
    const nextMonthIndex = monthIndex === 11 ? 0 : monthIndex + 1;
    const nextMonthFirst = `${nextMonthYear}-${String(nextMonthIndex + 1).padStart(2, '0')}-01`;
    const lastDayStr = addDays(nextMonthFirst, -1);
    const totalDaysShown = diffDays(gridStart, lastDayStr) + 1;
    const cellCount = Math.ceil(totalDaysShown / 7) * 7;

    const cells = [];
    for (let i = 0; i < cellCount; i++) {
        const date = addDays(gridStart, i);
        const log = logsByDate.get(date) || null;
        const monthNum = Number(date.slice(5, 7)) - 1;
        cells.push({
            date,
            day: Number(date.slice(8, 10)),
            isCurrentMonth: monthNum === monthIndex,
            isToday: date === todayStr,
            isFuture: date > todayStr,
            isScheduled: isScheduledOnDate(habit, date),
            completed: isHabitCompletedLog(log, habit),
            log,
        });
    }
    return cells;
}

/** Build Mon-Sun column-major cells for a compact multi-week heatmap card. */
export function getHeatmapCells(habit, logsByDate = new Map(), weeks = 22, todayStr = toLocalDateStr()) {
    const safeWeeks = Math.max(4, Number(weeks) || 22);
    const currentWeekEnd = addDays(isoWeekStart(todayStr), 6);
    const gridStart = addDays(currentWeekEnd, -(safeWeeks * 7 - 1));
    const total = safeWeeks * 7;

    const cells = [];
    for (let i = 0; i < total; i++) {
        const date = addDays(gridStart, i);
        const log = logsByDate.get(date) || null;
        const completed = isHabitCompletedLog(log, habit);
        const partial = !completed && Boolean(log && Number(log.value || 0) > 0);
        cells.push({
            date,
            isToday: date === todayStr,
            isFuture: date > todayStr,
            isScheduled: isScheduledOnDate(habit, date),
            completed,
            partial,
        });
    }
    return cells;
}

/** Count completions in the current Mon-Sun ISO week vs scheduled target. */
export function getCurrentWeekProgress(habit, completedSet = new Set(), todayStr = toLocalDateStr()) {
    const weekStart = isoWeekStart(todayStr);
    let done = 0;
    for (let i = 0; i < 7; i++) {
        if (completedSet.has(addDays(weekStart, i))) {
            done++;
        }
    }
    const freq = habit?.frequency || 'daily';
    const target = freq === 'weekly'
        ? 1
        : (freq === 'custom_days' ? normalizeTargetDays(habit?.target_days).length : 7);

    return { done: freq === 'weekly' ? Math.min(done, 1) : done, target };
}
