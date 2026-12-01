import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { formatMoney, type MoneySign } from '@/utils/money';

interface AmountsState {
  /** Amounts on the dashboard shown as dots, for checking the app in public. */
  hidden: boolean;
  toggle: () => void;
}

export const useAmountsStore = create<AmountsState>()(
  persist(
    (set) => ({
      hidden: false,
      toggle: () => set((state) => ({ hidden: !state.hidden })),
    }),
    { name: 'spendlog.amounts', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const MASK = '$ ••••';

/** `formatMoney`, or a mask while amounts are hidden. Re-renders when the toggle flips. */
export function useMoney(): (value: Parameters<typeof formatMoney>[0], sign?: MoneySign) => string {
  const hidden = useAmountsStore((state) => state.hidden);
  return (value, sign) => (hidden ? MASK : formatMoney(value, sign));
}
