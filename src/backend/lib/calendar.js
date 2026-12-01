export const calendar = {
    months() {
        return [
            { value: '01', label: 'January' },
            { value: '02', label: 'February' },
            { value: '03', label: 'March' },
            { value: '04', label: 'April' },
            { value: '05', label: 'May' },
            { value: '06', label: 'June' },
            { value: '07', label: 'July' },
            { value: '08', label: 'August' },
            { value: '09', label: 'September' },
            { value: '10', label: 'October' },
            { value: '11', label: 'November' },
            { value: '12', label: 'December' },
        ];
    },

    years(viewingYear = new Date().getFullYear()) {
        const currentYear = new Date().getFullYear();
        const start = Math.min(currentYear - 3, viewingYear);
        const end = Math.max(currentYear + 1, viewingYear);
        const years = [];
        for (let y = start; y <= end; y++) {
            years.push(y);
        }
        return years;
    },

    currentMonth() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    },

    prevMonth(monthStr) {
        const [y, m] = (monthStr || this.currentMonth()).split('-').map(Number);
        const d = new Date(y, m - 2, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    },

    nextMonth(monthStr) {
        const [y, m] = (monthStr || this.currentMonth()).split('-').map(Number);
        const d = new Date(y, m, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    },

    formatMonth(monthStr) {
        if (!monthStr || typeof monthStr !== 'string' || !monthStr.includes('-')) return '';
        const [year, m] = monthStr.split('-').map(Number);
        if (isNaN(year) || isNaN(m)) return '';
        return new Date(year, m - 1, 1).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
        });
    },

    formatDay(dateStr) {
        if (!dateStr || typeof dateStr !== 'string' || !dateStr.includes('-')) return '';
        const [year, m, d] = dateStr.split('-').map(Number);
        if (isNaN(year) || isNaN(m) || isNaN(d)) return '';
        return new Date(year, m - 1, d).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
        });
    },
};
