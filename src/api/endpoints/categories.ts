import { svc } from '@/backend';
import type { Category, CategoryColor } from '@/types/api';

import { ApiError } from '../client';
import { mapCategory } from '../map';

export interface CategoryFilters {
  name?: string;
  color?: CategoryColor;
  /** `name` or `expenses`. */
  sort?: string;
}

export async function listCategories(filters: CategoryFilters = {}): Promise<Category[]> {
  const [rows, counts] = await Promise.all([svc.categories.list(), svc.categories.getExpenseCounts()]);
  let list = (rows as Record<string, unknown>[]).map((row) => mapCategory({ ...row, expenses_count: (counts as Record<string, number>)[row.id as string] ?? 0 })!);
  const needle = filters.name?.trim().toLocaleLowerCase();
  if (needle) list = list.filter((c) => c.name.toLocaleLowerCase().includes(needle));
  if (filters.color) list = list.filter((c) => c.color === filters.color);
  list.sort((a, b) => (filters.sort === 'expenses' ? (b.expenses_count ?? 0) - (a.expenses_count ?? 0) : a.name.localeCompare(b.name)));
  return list;
}

export interface CategoryPayload {
  name: string;
  color: CategoryColor;
  icon: string;
}

export async function createCategory(payload: CategoryPayload): Promise<Category> {
  return mapCategory(await svc.categories.create({ name: payload.name.trim(), color: payload.color, icon: payload.icon }))!;
}

export async function updateCategory(uuid: string, payload: CategoryPayload): Promise<Category> {
  return mapCategory(await svc.categories.update(uuid, { name: payload.name.trim(), color: payload.color, icon: payload.icon }))!;
}

/** `409` when expenses still reference it. */
export async function deleteCategory(uuid: string): Promise<void> {
  try {
    await svc.categories.delete(uuid);
  } catch (error) {
    if ((error as { inUse?: boolean }).inUse) throw new ApiError('This category is still in use and cannot be deleted.', 409);
    throw error;
  }
}
