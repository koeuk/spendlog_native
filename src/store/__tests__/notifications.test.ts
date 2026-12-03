import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNotificationStore as store, type AppNotification } from '../notifications';

const item: Omit<AppNotification, 'read'> = { id: 'budget:one', kind: 'budget', title: 'Budget', body: '80%', at: 1 };
beforeEach(async () => { await store.getState().activate(null); await AsyncStorage.clear(); });
it('persists history, unread state, and preferences per account', async () => {
  await store.getState().activate('alice');
  store.getState().add('alice', item);
  store.getState().markRead(item.id);
  store.getState().configure({ expense: true, expenseThreshold: 20 });
  await store.getState().activate('bob');
  expect(store.getState().items).toEqual([]);
  expect(store.getState().preferences.expense).toBe(false);
  expect(store.getState().add('alice', item)).toBe(false);
  await store.getState().activate('alice');
  expect(store.getState().items[0].read).toBe(true);
  expect(store.getState().preferences.expenseThreshold).toBe(20);
});
it('does not repeat an alert after it is read or cleared', async () => {
  await store.getState().activate('alice');
  expect(store.getState().add('alice', item)).toBe(true);
  store.getState().clear();
  expect(store.getState().add('alice', item)).toBe(false);
  expect(store.getState().items).toEqual([]);
});
it('replaces future reminders and preserves delivered history without duplicates', async () => {
  await store.getState().activate('alice');
  const reminder = { ...item, id: 'reminder:one', reminder: true, at: 200 };
  store.getState().reconcile('alice', [reminder], 100);
  expect(store.getState().add('alice', reminder)).toBe(false);
  store.getState().reconcile('alice', [], 300);
  expect(store.getState().items).toHaveLength(1);
  store.getState().reconcile('alice', [{ ...reminder, id: 'future', at: 1000 }], 300);
  store.getState().reconcile('alice', [], 300);
  expect(store.getState().items.map((i) => i.id)).toEqual(['reminder:one']);
});
it('ignores disabled categories and stale account reconciliation', async () => {
  await store.getState().activate('alice');
  store.getState().configure({ budget: false });
  expect(store.getState().add('alice', item)).toBe(false);
  store.getState().reconcile('bob', [{ ...item, reminder: true }]);
  expect(store.getState().items).toEqual([]);
});
