import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type NotificationKind = 'expense' | 'habit' | 'budget' | 'borrowing';
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  at: number;
  read: boolean;
  reminder?: boolean;
}
export interface NotificationPreferences {
  phone: boolean;
  expense: boolean;
  habit: boolean;
  budget: boolean;
  borrowing: boolean;
  expenseThreshold: number;
}
const defaults: NotificationPreferences = { phone: false, expense: false, habit: true, budget: true, borrowing: true, expenseThreshold: 0 };
const key = (id: string) => `spendlog.notifications.v1.${id}`;
let revision = 0;
let writes = Promise.resolve();
interface State {
  owner: string | null;
  ready: boolean;
  items: AppNotification[];
  seen: string[];
  preferences: NotificationPreferences;
  activate: (owner: string | null) => Promise<void>;
  configure: (patch: Partial<NotificationPreferences>) => void;
  add: (owner: string, item: Omit<AppNotification, 'read'>) => boolean;
  reconcile: (owner: string, reminders: Omit<AppNotification, 'read'>[], now?: number) => void;
  markRead: (id?: string) => void;
  clear: () => void;
}
function save() {
  const { owner, items, seen, preferences } = useNotificationStore.getState();
  if (!owner) return;
  const json = JSON.stringify({ items, seen, preferences });
  writes = writes.catch(() => {}).then(() => AsyncStorage.setItem(key(owner), json));
  void writes.catch(() => {});
}
export const useNotificationStore = create<State>((set, get) => ({
  owner: null, ready: false, items: [], seen: [], preferences: { ...defaults },
  async activate(owner) {
    const version = ++revision;
    set({ owner, ready: false, items: [], seen: [], preferences: { ...defaults } });
    await writes.catch(() => {});
    let cached;
    try { cached = owner ? JSON.parse(await AsyncStorage.getItem(key(owner)) || 'null') : null; } catch { /* Start with an empty inbox. */ }
    if (version !== revision) return;
    set({ ready: true, items: Array.isArray(cached?.items) ? cached.items : [], seen: Array.isArray(cached?.seen) ? cached.seen : [], preferences: { ...defaults, ...cached?.preferences } });
  },
  configure(patch) {
    set({ preferences: { ...get().preferences, ...patch } });
    save();
  },
  add(owner, item) {
    const state = get();
    if (!state.ready || state.owner !== owner || !state.preferences[item.kind] || state.seen.includes(item.id) || state.items.some((existing) => existing.id === item.id)) return false;
    set({ items: [{ ...item, read: false }, ...state.items].slice(0, 500), seen: [...state.seen, item.id].slice(-2000) });
    save();
    return true;
  },
  reconcile(owner, reminders, now = Date.now()) {
    const state = get();
    if (!state.ready || state.owner !== owner) return;
    const past = state.items.filter((item) => !item.reminder || item.at <= now);
    const fresh = reminders.filter((item) => state.preferences[item.kind] && !state.seen.includes(item.id) && !past.some((p) => p.id === item.id));
    const items = [...past, ...fresh.map((item) => ({ ...item, read: false }))].sort((a, b) => b.at - a.at).slice(0, 500);
    const seen = [...new Set([...state.seen, ...items.filter((item) => item.at <= now).map((item) => item.id)])].slice(-2000);
    set({ items, seen });
    save();
  },
  markRead(id) {
    set({ items: get().items.map((item) => item.at <= Date.now() && (!id || item.id === id) ? { ...item, read: true } : item) });
    save();
  },
  clear() {
    const state = get();
    set({ seen: [...new Set([...state.seen, ...state.items.filter((item) => item.at <= Date.now()).map((item) => item.id)])].slice(-2000), items: state.items.filter((item) => item.at > Date.now()) });
    save();
  },
}));
