import { useMutation, useQuery } from '@tanstack/react-query';

import { checkIn, createHabit, deleteHabit, getHabit, listHabits, updateHabit, type HabitPayload } from '@/api/endpoints/habits';
import { queryClient } from '@/api/queryClient';
import type { Habit } from '@/types/api';

const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['habits'] }), queryClient.invalidateQueries({ queryKey: ['activity'] })]);

export function useHabits(includeArchived = false) {
  return useQuery({ queryKey: ['habits', 'list', includeArchived], queryFn: () => listHabits(includeArchived) });
}

export function useHabit(uuid: string) {
  return useQuery({ queryKey: ['habits', 'one', uuid], queryFn: () => getHabit(uuid), enabled: !!uuid });
}

export function useSaveHabit() {
  return useMutation({
    mutationFn: ({ uuid, payload }: { uuid?: string; payload: HabitPayload }) => (uuid ? updateHabit(uuid, payload) : createHabit(payload)),
    onSuccess: refresh,
  });
}

export function useDeleteHabit() {
  return useMutation({ mutationFn: deleteHabit, onSuccess: refresh });
}

export function useCheckIn() {
  return useMutation({
    mutationFn: ({ habit, day, done, value }: { habit: Habit; day?: string; done: boolean; value?: number }) => checkIn(habit, day, done, value),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['habits'] }),
  });
}
