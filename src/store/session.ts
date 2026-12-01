import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { emitUnauthorized, errorStatus, isNetworkError, onUnauthorized } from '@/api/client';
import { logout, me } from '@/api/endpoints/auth';
import { queryClient } from '@/api/queryClient';
import { hydrateLocalStorage } from '@/backend/lib/storage';
import { supabase } from '@/backend/lib/supabase';
import { expenseSummaryService } from '@/backend/services/expenseSummary';
import type { AuthResponse, User } from '@/types/api';

const USER_KEY = 'spendlog.user';

export type SessionStatus = 'restoring' | 'signed-out' | 'signed-in';

interface SessionState {
  status: SessionStatus;
  user: User | null;
  /** Read the stored token and confirm it with `GET /me`. Runs once at launch. */
  restore: () => Promise<void>;
  signIn: (auth: AuthResponse) => Promise<void>;
  signOut: (options?: { revoke?: boolean }) => Promise<void>;
  setUser: (user: User) => void;
}

async function readCachedUser(): Promise<User | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as Partial<User> | null;
    return cached && typeof cached.uuid === 'string' && typeof cached.email === 'string' ? (cached as User) : null;
  } catch {
    return null;
  }
}

function cacheUser(user: User | null): void {
  const write = user ? AsyncStorage.setItem(USER_KEY, JSON.stringify(user)) : AsyncStorage.removeItem(USER_KEY);
  write.catch(() => {});
}

/**
 * A signed-in account whose email is not confirmed yet sees only the
 * verify-email screen. Only an explicit `null` counts: a user cached without
 * the field is let through rather than locked out.
 */
export function needsEmailVerification(user: User | null | undefined): boolean {
  return user?.email_verified_at === null;
}

export const useSessionStore = create<SessionState>()((set, get) => ({
  status: 'restoring',
  user: null,

  async restore() {
    await hydrateLocalStorage();
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      set({ status: 'signed-out', user: null });
      return;
    }
    try {
      const user = await me();
      cacheUser(user);
      set({ status: 'signed-in', user });
    } catch (error) {
      const cached = await readCachedUser();
      // A 401 means the token is dead (the interceptor already dropped it).
      // Only a real connection failure may use the cached account. A malformed
      // response (for example frontend HTML from a wrong base URL) signs out
      // instead of putting `undefined` into the session.
      if (errorStatus(error) === 401 || !cached || !isNetworkError(error)) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        cacheUser(null);
        set({ status: 'signed-out', user: null });
      } else {
        set({ status: 'signed-in', user: cached });
      }
    }
  },

  async signIn({ user }) {
    // Supabase already stored its session; only the profile is cached here.
    cacheUser(user);
    set({ status: 'signed-in', user });
  },

  async signOut({ revoke = true } = {}) {
    if (revoke) {
      try {
        await logout();
      } catch {
        // The token may already be gone; the local session ends either way.
      }
    }
    cacheUser(null);
    expenseSummaryService.invalidate();
    // Another account must never see this one's cached rows.
    queryClient.clear();
    set({ status: 'signed-out', user: null });
  },

  setUser(user) {
    cacheUser(user);
    if (get().user?.uuid !== user.uuid || get().user !== user) set({ user });
  },
}));

// A session Supabase ends on its own (refresh token revoked) signs the app out too.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && useSessionStore.getState().status === 'signed-in') emitUnauthorized();
});

onUnauthorized(() => {
  const session = useSessionStore.getState();
  if (session.status !== 'signed-out') void session.signOut({ revoke: false });
});
