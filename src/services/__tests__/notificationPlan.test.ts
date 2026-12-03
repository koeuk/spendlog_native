import type { BudgetSummary, Habit } from '@/types/api';
import { buildNotificationPlan } from '../notificationPlan';

jest.mock('@/i18n', () => ({ t: (key: string) => key }));
const preferences = { phone: false, expense: false, habit: true, budget: true, borrowing: true, expenseThreshold: 0 };
const budgets = { month: '2026-12', overall: { status: 'warning', spent: '80', budget: '100' }, categories: [] } as unknown as BudgetSummary;
const habit = { uuid: 'h', name: 'Read', frequency: 'custom_days', target_days: [1], reminder_time: '18:30', archived: false, completed_dates: [] } as unknown as Habit;
const now = new Date(2026, 11, 7, 8); // Monday, device local time.
it('uses local reminder times and custom weekdays, skipping completed and archived habits', () => {
  const result = buildNotificationPlan(budgets, [habit], [], preferences, now);
  const reminders = result.filter((i) => i.kind === 'habit');
  expect(reminders).toHaveLength(1);
  expect(new Date(reminders[0].at).getHours()).toBe(18);
  expect(new Date(reminders[0].at).getMinutes()).toBe(30);
  expect(buildNotificationPlan(budgets, [{ ...habit, completed_dates: ['2026-12-07'] }], [], preferences, now).filter((i) => i.kind === 'habit')).toHaveLength(0);
  expect(buildNotificationPlan(budgets, [{ ...habit, archived: true }], [], preferences, now).filter((i) => i.kind === 'habit')).toHaveLength(0);
});
it('creates stable budget IDs with separate warning and over-budget alerts', () => {
  const warning = buildNotificationPlan(budgets, [], [], preferences, now)[0];
  expect(warning.id).toBe('budget:2026-12:overall:warning');
  const over = buildNotificationPlan({ ...budgets, overall: { ...budgets.overall, spent: '101', status: 'over' } }, [], [], preferences, now)[0];
  expect(over.id).not.toBe(warning.id);
});
it('ignores paid debts and schedules due/overdue reminders at 9 AM', () => {
  const debts = [{ uuid: 'd', lender: 'Bank', due_on: '2026-12-08', remaining: '50' }, { uuid: 'paid', lender: 'Paid', due_on: '2026-12-01', remaining: '0' }];
  const reminders = buildNotificationPlan(budgets, [], debts, preferences, now).filter((i) => i.kind === 'borrowing');
  expect(reminders).toHaveLength(6);
  expect(reminders[0].title).toBe('Repayment due today');
  expect(new Date(reminders[0].at).getHours()).toBe(9);
  expect(reminders[1].title).toBe('Repayment overdue');
});
it('respects categories and bounds the number of future reminders', () => {
  expect(buildNotificationPlan(budgets, [habit], [], { ...preferences, budget: false, habit: false }, now)).toEqual([]);
  const many = Array.from({ length: 100 }, (_, i) => ({ ...habit, uuid: String(i), frequency: 'daily' as const }));
  expect(buildNotificationPlan(budgets, many, [], preferences, now).filter((i) => i.at > now.getTime())).toHaveLength(50);
});

it('uses actual amounts at budget thresholds instead of rounded status', () => {
  const below = { ...budgets, overall: { ...budgets.overall, spent: '79.5' } };
  expect(buildNotificationPlan(below, [], [], preferences, now)).toHaveLength(0);
  const over = { ...budgets, overall: { ...budgets.overall, spent: '100.1' } };
  expect(buildNotificationPlan(over, [], [], preferences, now)[0].title).toBe('Budget exceeded');
});
