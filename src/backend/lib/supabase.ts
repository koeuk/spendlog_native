import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

/**
 * The same Supabase project the web app (`../budget`) uses. Both values are
 * public: authorization is the database's RLS, never this key.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

if (!url || !anonKey) {
  console.warn('EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are not set. Copy .env.example to .env.');
}

/** Static web rendering runs in Node with no `window`: keep no session there. */
const isServer = Platform.OS === 'web' && typeof window === 'undefined';
const serverStorage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
};

export const supabase = createClient(url || 'http://localhost', anonKey || 'missing', {
  auth: {
    storage: isServer ? serverStorage : AsyncStorage,
    persistSession: true,
    autoRefreshToken: !isServer,
    // The Google redirect is read by hand (see loginWithGoogle), never from the page URL.
    detectSessionInUrl: false,
    // Google sign-in returns a one-time code that is exchanged for the session.
    flowType: 'pkce',
  },
});

// Refresh tokens only while the app is in the foreground, as Supabase recommends for RN.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
