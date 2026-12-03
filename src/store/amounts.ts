import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { SummaryCardId } from '@/store/dashboardCards';
import { formatMoney, type MoneySign } from '@/utils/money';

/** A dashboard card whose amounts can be hidden on their own. */
export type AmountCard = SummaryCardId | 'month' | 'netWorth'
  | 'reportBalance' | 'reportCarryover' | 'reportIncome' | 'reportSpent' | 'reportNet'
  | 'reportTotalSpent' | 'reportDailyAverage' | 'reportTransactions' | 'reportTopCategory';

interface AmountsState {
  /** Amounts on the dashboard shown as dots, for checking the app in public. */
  hidden: boolean;
  toggle: () => void;
  /** Cards hidden one by one, on top of the switch for all of them. */
  hiddenCards: Partial<Record<AmountCard, boolean>>;
  toggleCard: (card: AmountCard) => void;
}

export const useAmountsStore = create<AmountsState>()(
  persist(
    (set) => ({
      hidden: false,
      toggle: () => set((state) => ({ hidden: !state.hidden })),
      hiddenCards: {},
      toggleCard: (card) => set((state) => ({ hiddenCards: { ...state.hiddenCards, [card]: !state.hiddenCards[card] } })),
    }),
    { name: 'spendlog.amounts', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const MASK = '$ ••••';

/** Whether a card's amounts are masked: by the switch for all, or by its own. */
export function useCardHidden(card?: AmountCard): boolean {
  return useAmountsStore((state) => state.hidden || (card ? Boolean(state.hiddenCards[card]) : false));
}

/**
 * `formatMoney`, or a mask while amounts are hidden. Pass a card to also
 * follow that card's own eye. Re-renders when either toggle flips.
 */
export function useMoney(card?: AmountCard): (value: Parameters<typeof formatMoney>[0], sign?: MoneySign) => string {
  const hidden = useCardHidden(card);
  return (value, sign) => (hidden ? MASK : formatMoney(value, sign));
}
