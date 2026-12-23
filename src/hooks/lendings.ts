import { useMutation, useQuery } from '@tanstack/react-query';

import {
  addLendingRepayment,
  createLending,
  deleteLending,
  deleteLendingRepayment,
  getLending,
  getLendingBorrowers,
  getLendingsOverview,
  updateLending,
  type LendingPayload,
  type LendingRepaymentPayload,
  type LendingStatusFilter,
} from '@/api/endpoints/lendings';

import { invalidate, keys, touches } from './keys';

export function useLendings(status: LendingStatusFilter) {
  return useQuery({ queryKey: keys.lendings(status), queryFn: () => getLendingsOverview(status) });
}

export function useLending(uuid: string) {
  return useQuery({ queryKey: keys.lending(uuid), queryFn: () => getLending(uuid), enabled: uuid !== '' });
}

export function useLendingBorrowers() {
  return useQuery({ queryKey: keys.lendingBorrowers, queryFn: getLendingBorrowers, staleTime: 60_000 });
}

export function useSaveLending() {
  return useMutation({
    mutationFn: ({ uuid, payload }: { uuid?: string; payload: LendingPayload }) => (uuid ? updateLending(uuid, payload) : createLending(payload)),
    onSuccess: () => invalidate(...touches.lending),
  });
}

export function useDeleteLending() {
  return useMutation({ mutationFn: deleteLending, onSuccess: () => invalidate(...touches.lending) });
}

export function useAddLendingRepayment() {
  return useMutation({
    mutationFn: ({ lendingUuid, payload }: { lendingUuid: string; payload: LendingRepaymentPayload }) => addLendingRepayment(lendingUuid, payload),
    onSuccess: () => invalidate(...touches.lending),
  });
}

export function useDeleteLendingRepayment() {
  return useMutation({ mutationFn: deleteLendingRepayment, onSuccess: () => invalidate(...touches.lending) });
}
