import { PERMISSIONS } from '@/backend/lib/permissions';
import type { User } from '@/types/api';

import { useSessionStore } from './session';

/** The permission catalogue shared with the web app (`backend/lib/permissions.js`). */
export type Permission =
  | 'dashboard.view' | 'reports.view' | 'chat.use'
  | 'expenses.view' | 'expenses.create' | 'expenses.update' | 'expenses.delete'
  | 'expenses.view_any' | 'expenses.update_any' | 'expenses.delete_any'
  | 'categories.view' | 'categories.create' | 'categories.manage'
  | `${'budgets' | 'incomes' | 'savings' | 'borrowings' | 'notes' | 'habits'}.${'view' | 'create' | 'update' | 'delete'}`
  | 'settings.view' | 'settings.manage';

export const ALL_PERMISSIONS = PERMISSIONS as Permission[];

/**
 * Whether the account may do `permission`. An active admin may do anything;
 * anyone else needs it granted. Hiding is a courtesy — RLS still decides.
 */
export function userCan(user: User | null | undefined, permission: Permission): boolean {
  if (!user || (user.status && user.status !== 'active')) return false;
  if (user.is_admin) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

export function useCan(permission: Permission): boolean {
  return useSessionStore((state) => userCan(state.user, permission));
}

const HOME_CANDIDATES: { permission: Permission; href: string }[] = [
  { permission: 'dashboard.view', href: '/' },
  { permission: 'expenses.view', href: '/expenses' },
  { permission: 'budgets.view', href: '/budgets' },
  { permission: 'reports.view', href: '/reports' },
];

/** Where an account that may not open the dashboard lands: its first openable tab, else settings. */
export function homeHref(user: User | null | undefined): string {
  return HOME_CANDIDATES.find((c) => userCan(user, c.permission))?.href ?? '/settings';
}
