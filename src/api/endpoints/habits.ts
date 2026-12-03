import { svc } from '@/backend';
import { getCurrentWeekProgress, toLocalDateStr } from '@/backend/lib/habits';
import type { Habit, HabitFrequency } from '@/types/api';

import { validationError } from '../client';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function mapHabit(h: Row): Habit {
  const stats = h.stats ?? {};
  const logs = (h.logs ?? []) as Row[];
  const completed = logs.filter((l) => l.completed).map((l) => l.logged_on as string);
  const values: Record<string, number> = {};
  for (const l of logs) values[l.logged_on] = Number(l.value) || 0;
  const week = getCurrentWeekProgress(h, new Set(completed));
  return {
    uuid: h.id,
    name: h.name,
    description: h.description ?? null,
    color: h.color ?? 'green',
    icon: h.icon ?? 'flame',
    frequency: (h.frequency ?? 'daily') as HabitFrequency,
    target_days: h.target_days ?? [1, 2, 3, 4, 5, 6, 7],
    target_type: h.target_type === 'measurable' ? 'measurable' : 'boolean',
    target_value: Number(h.target_value) || 1,
    unit: h.unit ?? null,
    reminder_time: h.reminder_time ? String(h.reminder_time).slice(0, 5) : null,
    archived: Boolean(h.is_archived),
    completed_dates: completed,
    values,
    done_today: Boolean(stats.doneToday),
    current_streak: Number(stats.currentStreak) || 0,
    best_streak: Number(stats.bestStreak) || 0,
    completion_rate: Math.round(Number(stats.completionRate30) || 0),
    week: { done: week.done, target: week.target },
    created_at: h.created_at ?? '',
  };
}

export async function listHabits(includeArchived = false): Promise<Habit[]> {
  return ((await svc.habits.list({ includeArchived, force: true, days: 365 })) as Row[]).map(mapHabit);
}

export async function getHabit(uuid: string): Promise<Habit> {
  const row = await svc.habits.getById(uuid);
  if (!row) throw validationError('name', 'This habit no longer exists.');
  return mapHabit(row);
}

export interface HabitPayload {
  name: string;
  description?: string | null;
  color: string;
  icon: string;
  frequency: HabitFrequency;
  target_days: number[];
  target_type: 'boolean' | 'measurable';
  target_value?: number;
  unit?: string | null;
  reminder_time?: string | null;
  archived?: boolean;
}

function shape(payload: HabitPayload): Row {
  const name = payload.name.trim();
  if (!name) throw validationError('name', 'Name the habit.');
  if (name.length > 100) throw validationError('name', 'Keep the name under 100 characters.');
  if (payload.frequency === 'custom_days' && payload.target_days.length === 0) throw validationError('target_days', 'Pick at least one day.');
  if (payload.target_type === 'measurable' && !(Number(payload.target_value) > 0)) throw validationError('target_value', 'Enter a target above zero.');
  return {
    name,
    description: payload.description?.trim() || null,
    color: payload.color,
    icon: payload.icon,
    frequency: payload.frequency,
    target_days: payload.frequency === 'custom_days' ? payload.target_days : [1, 2, 3, 4, 5, 6, 7],
    target_type: payload.target_type,
    target_value: payload.target_type === 'measurable' ? Number(payload.target_value) : 1,
    unit: payload.target_type === 'measurable' ? payload.unit?.trim() || null : null,
    reminder_time: payload.reminder_time || null,
    ...(payload.archived !== undefined ? { is_archived: payload.archived } : {}),
  };
}

export async function createHabit(payload: HabitPayload): Promise<Habit> {
  const row = await svc.habits.create(shape(payload));
  return getHabit(row.id);
}

export async function updateHabit(uuid: string, payload: HabitPayload): Promise<Habit> {
  await svc.habits.update(uuid, shape(payload));
  return getHabit(uuid);
}

export async function deleteHabit(uuid: string): Promise<void> {
  await svc.habits.delete(uuid);
}

/**
 * Marks a day done or not. For a measurable habit `value` is what was
 * achieved; it counts as done once it reaches the target.
 */
export async function checkIn(habit: Habit, day: string = toLocalDateStr(), done = true, value?: number): Promise<void> {
  await svc.habits.toggleCheckIn({ id: habit.uuid, name: habit.name, target_value: habit.target_value }, day, { completed: done, value });
}
