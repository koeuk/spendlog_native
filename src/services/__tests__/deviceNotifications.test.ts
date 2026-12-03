import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useNotificationStore as store, type AppNotification } from '@/store/notifications';
import { presentNotification, replaceReminders, requestNotificationPermission } from '../deviceNotifications';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationChannelAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  dismissAllNotificationsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 }, IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
const reminder: AppNotification = { id: 'reminder:habit:h:tomorrow', kind: 'habit', title: 'Habit', body: 'Read', at: Date.now() + 86400000, reminder: true, read: false };
beforeEach(async () => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  await store.getState().activate('alice');
  store.getState().configure({ phone: true });
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true } as never);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([]);
});
it('creates an Android channel before requesting permission', async () => {
  expect(await requestNotificationPermission()).toBe(true);
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith('spendlog', expect.any(Object));
  expect(jest.mocked(Notifications.setNotificationChannelAsync).mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(Notifications.requestPermissionsAsync).mock.invocationCallOrder[0]);
});
it('cancels scheduled and delivered notifications when the account ends', async () => {
  await replaceReminders('alice', [reminder]);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({ identifier: reminder.id }));
  jest.clearAllMocks();
  await replaceReminders(null, []);
  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});
it('preserves unchanged reminders and cancels reminders removed by edits or repayments', async () => {
  await replaceReminders('alice', []);
  jest.clearAllMocks();
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([{ identifier: reminder.id, content: { title: reminder.title, body: reminder.body, data: { managed: true, at: reminder.at } } }] as never);
  await replaceReminders('alice', [reminder]);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  await replaceReminders('alice', []);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(reminder.id);
});
it('keeps denied notifications in the inbox and does not deliver stale-account alerts', async () => {
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false } as never);
  store.getState().add('alice', reminder);
  await presentNotification('alice', reminder);
  expect(store.getState().items).toHaveLength(1);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true } as never);
  await store.getState().activate('bob');
  await presentNotification('alice', reminder);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});
it('does not use native notification APIs on web', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  expect(await requestNotificationPermission()).toBe(false);
  await replaceReminders('alice', [reminder]);
  expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
});

it('allows quiet delivery with iOS provisional authorization', async () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false, ios: { status: 3 } } as never);
  await presentNotification('alice', reminder);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalled();
});
