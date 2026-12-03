import { t } from '@/i18n';
import { useNotificationStore, type AppNotification } from '@/store/notifications';
import { presentNotification } from './deviceNotifications';

export function notifyApp(owner: string, item: Omit<AppNotification, 'read'>) {
  const store = useNotificationStore.getState();
  if (store.add(owner, item) && store.preferences.phone) void presentNotification(owner, item).catch(() => {});
}
export function notifyExpense(owner: string, expense: { id: string; item: string | Record<string, string>; price: number | string; spent_on: string }) {
  const settings = useNotificationStore.getState().preferences;
  if (Number(expense.price) < settings.expenseThreshold) return;
  const name = typeof expense.item === 'string' ? expense.item : expense.item.en || expense.item.km || t('Expense');
  notifyApp(owner, { id: `expense:${expense.id}`, kind: 'expense', title: t('Expense added'), body: t(':name · $:amount · :date', { name, amount: Number(expense.price).toFixed(2), date: expense.spent_on }), at: Date.now() });
}
export function notifyHabit(owner: string, id: string, name: string, day: string) {
  notifyApp(owner, { id: `habit:${id}:${day}`, kind: 'habit', title: t('Habit completed'), body: t(':name · :date', { name, date: day }), at: Date.now() });
}
