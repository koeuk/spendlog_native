import { isValidYm } from './dates';

/** Even spending pace for the selected current month, using the server's local date. */
export function budgetPace(month: string, today: string, budget: number | null, spent: number) {
  if (!isValidYm(month) || today.slice(0, 7) !== month || budget === null || !Number.isFinite(budget) || budget < 0) return null;
  const [year, monthNumber] = month.split('-').map(Number);
  const days = new Date(year, monthNumber, 0).getDate();
  const day = Number(today.slice(8, 10));
  if (!Number.isInteger(day) || day < 1 || day > days) return null;
  const expected = budget * day / days;
  return { day, days, marker: day / days * 100, daily: budget / days, delta: Math.abs(expected - spent), under: spent <= expected };
}
