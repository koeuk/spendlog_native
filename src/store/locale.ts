import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { setApiLocale } from '@/api/client';
import { queryClient } from '@/api/queryClient';

export type Locale = 'en' | 'km';

export const LOCALES: { code: Locale; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'km', label: 'ខ្មែរ' },
];

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const useLocaleStore = create<LocaleState>()(
  persist(
    (set) => ({
      locale: 'en',
      setLocale: (locale) => {
        setApiLocale(locale);
        set({ locale });
        // Category, FAQ and note-type names are translated on the device now; read them again.
        void queryClient.invalidateQueries();
      },
    }),
    {
      name: 'spendlog.locale',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        if (state) setApiLocale(state.locale);
      },
    },
  ),
);
