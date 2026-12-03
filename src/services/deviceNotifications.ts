import { Platform } from 'react-native';

import { useNotificationStore, type AppNotification } from '@/store/notifications';

// Load the native module only after the platform check (including in tests).
async function native() {
  if (Platform.OS === 'web') return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Defer loading native code until after the web guard.
  return require('expo-notifications') as typeof import('expo-notifications');
}
function isGranted(permission: Awaited<ReturnType<typeof import('expo-notifications').getPermissionsAsync>>, api: typeof import('expo-notifications')) {
  // iOS provisional authorization allows quiet delivery without full alert permission.
  return permission.granted || permission.ios?.status === api.IosAuthorizationStatus.PROVISIONAL;
}
export async function requestNotificationPermission(): Promise<boolean> {
  const api = await native();
  if (!api) return false;
  if (Platform.OS === 'android') {
    await api.setNotificationChannelAsync('spendlog', { name: 'SpendLog alerts', importance: api.AndroidImportance.DEFAULT });
  }
  const permission = await api.requestPermissionsAsync();
  return isGranted(permission, api);
}
export async function presentNotification(owner: string, item: Omit<AppNotification, 'read'>) {
  const api = await native();
  if (!api || !isGranted(await api.getPermissionsAsync(), api)) return;
  const state = useNotificationStore.getState();
  if (state.owner !== owner || !state.preferences.phone || !state.preferences[item.kind]) return;
  await api.scheduleNotificationAsync({
    identifier: item.id,
    content: { title: item.title, body: item.body, data: { owner, notificationId: item.id }, sound: 'default' },
    trigger: { channelId: 'spendlog' },
  });
}
let lastOwner: string | null | undefined;
export async function replaceReminders(owner: string | null, items: AppNotification[]) {
  const api = await native();
  if (!api) return;
  if (lastOwner !== owner) {
    await api.cancelAllScheduledNotificationsAsync();
    await api.dismissAllNotificationsAsync();
    lastOwner = owner;
  }
  const permitted = owner && isGranted(await api.getPermissionsAsync(), api);
  const next = permitted ? items.filter((item) => item.reminder && item.at > Date.now()).sort((a, b) => a.at - b.at).slice(0, 50) : [];
  const scheduled = await api.getAllScheduledNotificationsAsync();
  const unchanged = new Set<string>();
  for (const request of scheduled) {
    if (request.content.data?.managed !== true) continue;
    const desired = next.find((item) => item.id === request.identifier);
    if (desired && request.content.data?.at === desired.at && request.content.title === desired.title && request.content.body === desired.body) unchanged.add(desired.id);
    else await api.cancelScheduledNotificationAsync(request.identifier);
  }
  for (const item of next) {
    const state = useNotificationStore.getState();
    if (state.owner !== owner || !state.preferences.phone) break;
    if (!state.preferences[item.kind]) continue;
    if (unchanged.has(item.id)) continue;
    await api.scheduleNotificationAsync({
      identifier: item.id,
      content: { title: item.title, body: item.body, sound: 'default', data: { owner, notificationId: item.id, at: item.at, managed: true } },
      trigger: { type: api.SchedulableTriggerInputTypes.DATE, date: new Date(item.at), channelId: 'spendlog' },
    });
  }
}
export async function observeNotifications(onOpen: (owner: string, id: string) => void) {
  const api = await native();
  if (!api) return () => {};
  api.setNotificationHandler({ handleNotification: async (notification) => {
    const state = useNotificationStore.getState();
    const show = state.ready && state.preferences.phone && notification.request.content.data?.owner === state.owner;
    return { shouldPlaySound: show, shouldSetBadge: false, shouldShowBanner: show, shouldShowList: show };
  } });
  const handle = (response: import('expo-notifications').NotificationResponse) => {
    const data = response.notification.request.content.data ?? {};
    if (typeof data.owner === 'string' && typeof data.notificationId === 'string') onOpen(data.owner, data.notificationId);
    api.clearLastNotificationResponse();
  };
  const subscription = api.addNotificationResponseReceivedListener(handle);
  const last = api.getLastNotificationResponse();
  if (last) handle(last);
  return () => subscription.remove();
}
