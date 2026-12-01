import { useMutation, useQuery } from '@tanstack/react-query';

import {
  createNote,
  deleteNote,
  deleteNoteType,
  getNote,
  listNotes,
  listNoteTypes,
  saveNoteType,
  updateNote,
  type NoteFilters,
  type NotePayload,
  type NoteTypePayload,
} from '@/api/endpoints/notes';

import { queryClient } from '@/api/queryClient';

import { useInfiniteList } from './useInfiniteList';

const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['notes'] }), queryClient.invalidateQueries({ queryKey: ['activity'] })]);

export function useNotes(filters: NoteFilters) {
  return useInfiniteList(['notes', 'list', filters], (page) => listNotes(filters, page));
}

export function useNote(uuid: string) {
  return useQuery({ queryKey: ['notes', 'one', uuid], queryFn: () => getNote(uuid), enabled: !!uuid });
}

export function useNoteTypes() {
  return useQuery({ queryKey: ['notes', 'types'], queryFn: listNoteTypes, staleTime: 60_000 });
}

export function useSaveNote() {
  return useMutation({
    mutationFn: ({ uuid, payload }: { uuid?: string; payload: NotePayload }) => (uuid ? updateNote(uuid, payload) : createNote(payload)),
    onSuccess: refresh,
  });
}

export function useDeleteNote() {
  return useMutation({ mutationFn: deleteNote, onSuccess: refresh });
}

export function useSaveNoteType() {
  return useMutation({ mutationFn: ({ uuid, payload }: { uuid?: string; payload: NoteTypePayload }) => saveNoteType(uuid, payload), onSuccess: refresh });
}

export function useDeleteNoteType() {
  return useMutation({ mutationFn: deleteNoteType, onSuccess: refresh });
}
