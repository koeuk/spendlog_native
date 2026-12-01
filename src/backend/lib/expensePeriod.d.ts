export interface ExpensePeriod {
  granularity: 'week' | 'month' | 'year' | 'all' | 'range';
  anchor: string;
  startDate: string | null;
  endDate: string | null;
  bucket: 'day' | 'month';
}

export function formatDate(date: Date): string;
export function parseDate(value: string | null | undefined): Date | null;
export function startOfWeek(date: Date): Date;
export function resolveExpensePeriod(granularity?: string, anchor?: string | null, now?: Date): ExpensePeriod & { startDate: string; endDate: string };
export function elapsedDays(period: ExpensePeriod, firstDate?: string | null, today?: string): number;
export function resolveMonthRange(fromMonth: string, toMonth: string): ExpensePeriod;
