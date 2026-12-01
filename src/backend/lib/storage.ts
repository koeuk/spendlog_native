import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The shared services keep a few small per-user preferences (opening balance,
 * session marker) in `localStorage`. React Native has none, so this installs a
 * synchronous in-memory one that writes through to AsyncStorage and is
 * hydrated once at launch, before the services are first called.
 */
const PREFIX = 'spendlog.';
const memory = new Map<string, string>();

const shim = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, String(value));
    void AsyncStorage.setItem(key, String(value)).catch(() => {});
  },
  removeItem: (key: string) => {
    memory.delete(key);
    void AsyncStorage.removeItem(key).catch(() => {});
  },
  clear: () => memory.clear(),
  key: (index: number) => Array.from(memory.keys())[index] ?? null,
  get length() {
    return memory.size;
  },
};

const g = globalThis as { localStorage?: unknown };
if (typeof g.localStorage === 'undefined') g.localStorage = shim;

export async function hydrateLocalStorage(): Promise<void> {
  if (g.localStorage !== shim) return;
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    for (const [key, value] of await AsyncStorage.multiGet(keys)) if (value !== null) memory.set(key, value);
  } catch {
    // A missing preference only falls back to its default.
  }
}
