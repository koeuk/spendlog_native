import { t } from '@/i18n';
import type { AppNotification, NotificationPreferences } from '@/store/notifications';
import type { BudgetSummary, Habit } from '@/types/api';
import { dateParam } from '@/utils/dates';

type Planned = Omit<AppNotification, 'read'>;
interface Debt { uuid: string; lender: string; due_on: string | null; remaining: number | string }
export function buildNotificationPlan(budgets: BudgetSummary, habits: Habit[], debts: Debt[], preferences: NotificationPreferences, now = new Date()): Planned[] {
  const plan: Planned[] = [];
  if (preferences.budget) {
    for (const row of [{ ...budgets.overall, name: t('Overall budget'), uuid: 'overall' }, ...budgets.categories]) {
      if (row.budget === null) continue;
      const spent = Number(row.spent);
      const budget = Number(row.budget);
      const status = spent > budget ? 'over' : budget > 0 && spent / budget >= 0.8 ? 'warning' : 'ok';
      if (status === 'ok') continue;
      plan.push({ id: `budget:${budgets.month}:${row.uuid}:${status}`, kind: 'budget', title: t(status === 'over' ? 'Budget exceeded' : 'Budget nearly spent'), body: t(':name · $:spent of $:budget', { name: row.name || t('Budget'), spent: Number(row.spent).toFixed(2), budget: Number(row.budget).toFixed(2) }), at: now.getTime() });
    }
  }
  for (let offset = 0; offset < 7; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const day = dateParam(date);
    if (preferences.habit) for (const habit of habits) {
      if (habit.archived || !habit.reminder_time || habit.completed_dates.includes(day)) continue;
      if (habit.frequency === 'custom_days' && !habit.target_days.includes(date.getDay() || 7)) continue;
      const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(habit.reminder_time);
      if (!match) continue;
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Number(match[1]), Number(match[2])).getTime();
      if (at <= now.getTime()) continue;
      plan.push({ id: `reminder:habit:${habit.uuid}:${day}`, kind: 'habit', title: t('Habit reminder'), body: habit.name, at, reminder: true });
    }
    if (preferences.borrowing) for (const debt of debts) {
      if (!debt.due_on || Number(debt.remaining) <= 0 || debt.due_on > day) continue;
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9).getTime();
      plan.push({ id: `reminder:borrowing:${debt.uuid}:${day}`, kind: 'borrowing', title: t(debt.due_on < day ? 'Repayment overdue' : 'Repayment due today'), body: t(':name · $:amount remaining · due :date', { name: debt.lender, amount: Number(debt.remaining).toFixed(2), date: debt.due_on }), at: Math.max(at, now.getTime()), reminder: true });
    }
  }
  const immediate = plan.filter((item) => item.at <= now.getTime());
  const future = plan.filter((item) => item.at > now.getTime()).sort((a, b) => a.at - b.at).slice(0, 50);
  return [...immediate, ...future];
}
