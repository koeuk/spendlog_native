import { useMutation, useQuery } from '@tanstack/react-query';

import {
  createSavingsEntry,
  deleteSavingsEntry,
  deleteSavingsPlan,
  getSavingsPlan,
  getSavingsSummary,
  listSavingsEntries,
  setSavingsPlan,
  updateSavingsEntry,
  contributeToGoal,
  createSavingsGoal,
  deleteSavingsGoal,
  listSavingsGoals,
  updateSavingsGoal,
  type SavingsEntryPayload,
  type SavingsGoalPayload,
} from '@/api/endpoints/savings';
import type { Currency, Ym } from '@/types/api';

import { invalidate, keys, touches } from './keys';

export function useSavingsSummary(month: Ym) {
  return useQuery({ queryKey: keys.savingsSummary(month), queryFn: () => getSavingsSummary(month) });
}

export function useSavingsEntries(month: Ym) {
  return useQuery({ queryKey: keys.savingsEntries(month), queryFn: () => listSavingsEntries(month) });
}

export function useSavingsPlan(month: Ym) {
  return useQuery({ queryKey: keys.savingsPlan(month), queryFn: () => getSavingsPlan(month) });
}

export function useSetSavingsPlan() {
  return useMutation({ mutationFn: setSavingsPlan, onSuccess: () => invalidate(...touches.savings) });
}

export function useDeleteSavingsPlan() {
  return useMutation({ mutationFn: deleteSavingsPlan, onSuccess: () => invalidate(...touches.savings) });
}

export function useSaveSavingsEntry() {
  return useMutation({
    mutationFn: ({ uuid, payload }: { uuid?: string; payload: SavingsEntryPayload }) =>
      uuid ? updateSavingsEntry(uuid, payload) : createSavingsEntry(payload),
    onSuccess: () => invalidate(...touches.savings),
  });
}

export function useDeleteSavingsEntry() {
  return useMutation({ mutationFn: deleteSavingsEntry, onSuccess: () => invalidate(...touches.savings) });
}

// Goals -----------------------------------------------------------------------

export function useSavingsGoals() {
  return useQuery({ queryKey: ['savings', 'goals'], queryFn: listSavingsGoals });
}

export function useSaveSavingsGoal() {
  return useMutation({
    mutationFn: ({ uuid, payload }: { uuid?: string; payload: SavingsGoalPayload }) =>
      uuid ? updateSavingsGoal(uuid, payload) : createSavingsGoal(payload),
    onSuccess: () => invalidate('savings', 'activity'),
  });
}

export function useDeleteSavingsGoal() {
  return useMutation({ mutationFn: deleteSavingsGoal, onSuccess: () => invalidate('savings', 'activity') });
}

export function useContributeToGoal() {
  return useMutation({
    mutationFn: ({ uuid, amount, currency }: { uuid: string; amount: string; currency?: Currency }) => contributeToGoal(uuid, amount, currency),
    onSuccess: () => invalidate('savings', 'activity'),
  });
}
