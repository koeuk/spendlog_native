import { svc } from '@/backend';
import { localized } from '@/backend/lib/i18n';
import type { Note, NoteType, Paginated } from '@/types/api';

import { validationError } from '../client';
import { paginated } from '../map';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function mapType(t: Row): NoteType {
  return { uuid: t.id, name: localized(t.name) || 'Note', color: t.color ?? 'slate', icon: t.icon ?? 'file-text', custom: Boolean(t.user_id ?? t.is_custom) };
}

function mapNote(n: Row): Note {
  return {
    uuid: n.id,
    title: n.title,
    content: n.content ?? '',
    occurred_at: n.occurred_at,
    occurred_time: n.occurred_time ?? null,
    type: n.note_type ? mapType(n.note_type) : null,
    created_at: n.created_at ?? '',
    updated_at: n.updated_at ?? '',
  };
}

export interface NoteFilters {
  search?: string;
  type?: string;
  from?: string;
  to?: string;
  per_page?: number;
}

export async function listNotes(filters: NoteFilters, page = 1): Promise<Paginated<Note>> {
  const perPage = filters.per_page ?? 30;
  const result = await svc.notes.listNotes({
    search: filters.search ?? '',
    noteTypeId: filters.type ?? '',
    startDate: filters.from ?? '',
    endDate: filters.to ?? '',
    page,
    perPage,
  });
  return paginated((result.notes as Row[]).map(mapNote), result.pagination.total, page, perPage);
}

export async function getNote(uuid: string): Promise<Note> {
  const row = await svc.notes.getNoteById(uuid);
  if (!row) throw validationError('title', 'This note no longer exists.');
  return mapNote(row);
}

export interface NotePayload {
  title: string;
  content?: string;
  type_uuid?: string | null;
  occurred_at: string;
  occurred_time?: string | null;
}

function shape(payload: NotePayload): Row {
  if (!payload.title.trim()) throw validationError('title', 'Give the note a title.');
  return {
    title: payload.title.trim(),
    content: payload.content?.trim() ?? '',
    note_type_id: payload.type_uuid || null,
    occurred_at: payload.occurred_at,
    occurred_time: payload.occurred_time || null,
  };
}

export async function createNote(payload: NotePayload): Promise<Note> {
  const row = await svc.notes.createNote(shape(payload));
  return getNote(row.id);
}

export async function updateNote(uuid: string, payload: NotePayload): Promise<Note> {
  await svc.notes.updateNote(uuid, shape(payload));
  return getNote(uuid);
}

export async function deleteNote(uuid: string): Promise<void> {
  await svc.notes.deleteNote(uuid);
}

export async function listNoteTypes(): Promise<NoteType[]> {
  return ((await svc.notes.listNoteTypes({ force: true })) as Row[]).map(mapType);
}

export interface NoteTypePayload {
  name: string;
  color: string;
  icon: string;
}

export async function saveNoteType(uuid: string | undefined, payload: NoteTypePayload): Promise<void> {
  if (!payload.name.trim()) throw validationError('name', 'Enter a name.');
  const body = { name: payload.name.trim(), color: payload.color, icon: payload.icon };
  if (uuid) await svc.notes.updateNoteType(uuid, body);
  else await svc.notes.createNoteType(body);
  svc.notes.invalidateNoteTypesCache();
}

/** Notes filed under it keep their text and lose the type. */
export async function deleteNoteType(uuid: string): Promise<void> {
  await svc.notes.deleteNoteType(uuid);
  svc.notes.invalidateNoteTypesCache();
}
