import type { useT } from '@/i18n';
import type { useTheme } from '@/theme/useTheme';
import { dayLabel } from '@/utils/dates';

type Translate = ReturnType<typeof useT>;
type Theme = ReturnType<typeof useTheme>;

/** One short line saying when the money should come back, and how worried to be. */
export function dueText(
  item: { overdue: boolean; due_soon: boolean; due_on?: string | null; days_diff?: number | null; next_due_on?: string | null; next_days_diff?: number | null },
  t: Translate,
  theme: Theme,
  locale: 'en' | 'km',
): { text: string; color: string } | null {
  const due = item.next_due_on ?? item.due_on ?? null;
  const diff = item.next_days_diff ?? item.days_diff ?? null;
  if (!due) return null;
  if (item.overdue) {
    return { color: theme.errorInk, text: diff ? t(':days days overdue', { days: Math.abs(diff) }) : t('Overdue since :date', { date: dayLabel(due, locale) }) };
  }
  if (diff === 0) return { color: '#D97706', text: t('Due today!') };
  if (item.due_soon) return { color: '#D97706', text: t(':days days left (:date)', { days: diff ?? 0, date: dayLabel(due, locale) }) };
  return { color: theme.faint(0.55), text: t('Due :date', { date: dayLabel(due, locale) }) };
}

