import { svc } from '@/backend';
import { localized } from '@/backend/lib/i18n';
import { normalizePermissions } from '@/backend/lib/permissions';
import { supabase } from '@/backend/lib/supabase';
import type {
  AdminUser,
  BrandingSettings,
  ColorSettings,
  Currency,
  Faq,
  FaqStatus,
  Paginated,
  RoleName,
  SpendingSettings,
  UserStatus,
} from '@/types/api';

import { ApiError, validationError } from '../client';
import { paginated } from '../map';
import type { PickedFile } from '../multipart';
import { BODY_PRESETS, BUTTON_PRESETS } from '../presets';

type Row = Record<string, any>;

// Users -----------------------------------------------------------------------

function mapAdminUser(u: Row): AdminUser {
  return {
    uuid: u.id,
    name: u.name ?? '',
    username: u.username ?? null,
    email: u.email ?? '',
    avatar_url: u.avatar_path ?? null,
    role: (u.role ?? 'user') as RoleName,
    status: (u.status ?? 'active') as UserStatus,
    permissions: normalizePermissions(u.permissions ?? []),
    expenses_count: Number(u.expenses_count) || 0,
    email_verified_at: u.created_at ?? null,
    created_at: u.created_at ?? '',
  };
}

/** Every account; `search` narrows to names, usernames and emails containing it. */
export async function listAdminUsers(page = 1, search?: string): Promise<Paginated<AdminUser>> {
  const perPage = 50;
  let users = ((await svc.settings.listUsers()) as Row[]).map(mapAdminUser);
  const needle = search?.trim().toLocaleLowerCase();
  if (needle) {
    users = users.filter((u) => [u.name, u.username ?? '', u.email].some((v) => v.toLocaleLowerCase().includes(needle)));
  }
  const from = (page - 1) * perPage;
  return paginated(users.slice(from, from + perPage), users.length, page, perPage);
}

export interface AdminUserPayload {
  name: string;
  email: string;
  /** Not used on Supabase: accounts sign themselves up. */
  password?: string;
  password_confirmation?: string;
  role: Exclude<RoleName, 'super_admin'>;
  status: UserStatus;
}

/**
 * Accounts are created by signing up; Supabase only lets a server create
 * users. The admin screen hides "Add user"; this stays for the type.
 */
export async function createAdminUser(_payload: AdminUserPayload): Promise<AdminUser> {
  throw new ApiError('New accounts sign themselves up. Ask the person to register, then set their role here.', 403);
}

export async function updateAdminUser(uuid: string, payload: AdminUserPayload): Promise<AdminUser> {
  if (!payload.name.trim()) throw validationError('name', 'Enter a name.');
  const { error } = await supabase
    .from('users')
    .update({ name: payload.name.trim(), updated_at: new Date().toISOString() })
    .eq('id', uuid);
  if (error) throw error;
  const current = await svc.settings.getUserById(uuid);
  // The owner's role is never changed from here.
  if (current?.role !== 'super_admin') await svc.settings.updateUserRole(uuid, payload.role);
  await svc.settings.updateUserStatus(uuid, payload.status);
  return mapAdminUser(await svc.settings.getUserById(uuid));
}

/** Grants exactly these permissions (prerequisites are added, e.g. edit → view). */
export async function updateAdminUserPermissions(uuid: string, permissions: string[]): Promise<string[]> {
  const saved = await svc.settings.updateUserPermissions(uuid, normalizePermissions(permissions));
  return normalizePermissions(saved.permissions);
}

/** Through the `delete-user` edge function; an account cannot delete itself. */
export async function deleteAdminUser(uuid: string): Promise<void> {
  await svc.settings.deleteUser(uuid);
}

async function setUserAvatar(uuid: string, url: string | null): Promise<AdminUser> {
  const { error } = await supabase.from('users').update({ avatar_path: url, updated_at: new Date().toISOString() }).eq('id', uuid);
  if (error) throw error;
  return mapAdminUser(await svc.settings.getUserById(uuid));
}

export async function uploadAdminUserAvatar(uuid: string, file: PickedFile): Promise<AdminUser> {
  return setUserAvatar(uuid, await uploadPublic(`${uuid}/${Date.now()}`, file));
}

export async function removeAdminUserAvatar(uuid: string): Promise<AdminUser> {
  return setUserAvatar(uuid, null);
}

async function uploadPublic(pathWithoutExt: string, file: PickedFile): Promise<string> {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase();
  if (ext === 'svg') throw validationError('logo', 'SVG files are not accepted.');
  const body = await (await fetch(file.uri)).arrayBuffer();
  const path = `${pathWithoutExt}.${ext}`;
  const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType: file.type || 'image/png', upsert: true });
  if (error) throw error;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

// FAQ -------------------------------------------------------------------------

function mapFaq(f: Row): Faq {
  return { uuid: f.id, question: localized(f.question), answer: localized(f.answer), status: f.status, position: f.position ?? 0 };
}

/** Published entries for everyone; drafts too for those who manage settings. */
export async function listFaqs(includeDrafts = false): Promise<Faq[]> {
  return ((await svc.settings.listFaqs(includeDrafts)) as Row[]).map(mapFaq);
}

export interface FaqPayload {
  question: string;
  answer: string;
  status: FaqStatus;
}

export async function createFaq(payload: FaqPayload): Promise<Faq> {
  const existing = await listFaqs(true);
  return mapFaq(
    await svc.settings.createFaq({ ...payload, position: existing.reduce((max, f) => Math.max(max, f.position), 0) + 1 }),
  );
}

export async function updateFaq(uuid: string, payload: FaqPayload): Promise<Faq> {
  return mapFaq(await svc.settings.updateFaq(uuid, { question: { en: payload.question }, answer: { en: payload.answer }, status: payload.status }));
}

export async function deleteFaq(uuid: string): Promise<void> {
  await svc.settings.deleteFaq(uuid);
}

// Spending --------------------------------------------------------------------

export async function getSpendingSettings(): Promise<SpendingSettings> {
  const s = await svc.settings.getAppSettings({ force: true });
  return {
    khr_per_usd: Number(s.khr_per_usd) || 4000,
    default_currency: (s.default_currency as Currency) || 'USD',
    spending_guidance_enabled: s.spending_guidance_enabled !== false,
    spending_warning: localized(s.spending_warning),
    spending_advice: localized(s.spending_advice),
  };
}

export interface SpendingPayload {
  enabled: boolean;
  warning?: string;
  advice?: string;
  khr_per_usd?: number;
  default_currency?: Currency;
}

export async function updateSpendingSettings(payload: SpendingPayload): Promise<SpendingSettings> {
  if (payload.khr_per_usd !== undefined && !(payload.khr_per_usd > 0)) throw validationError('khr_per_usd', 'Enter a rate above zero.');
  const current = await svc.settings.getAppSettings({ force: true });
  const merge = (field: unknown, value?: string) =>
    value === undefined ? field : { ...(field && typeof field === 'object' ? (field as object) : {}), en: value };
  await svc.settings.updateAppSettings({
    spending_guidance_enabled: payload.enabled,
    spending_warning: merge(current.spending_warning, payload.warning),
    spending_advice: merge(current.spending_advice, payload.advice),
    ...(payload.khr_per_usd !== undefined ? { khr_per_usd: payload.khr_per_usd } : {}),
    ...(payload.default_currency ? { default_currency: payload.default_currency } : {}),
  });
  return getSpendingSettings();
}

// Branding --------------------------------------------------------------------

export async function getBrandingSettings(): Promise<BrandingSettings> {
  const s = await svc.settings.getAppSettings({ force: true });
  return { app_name: s.app_name || 'SpendLog', copyright_holder: s.copyright_holder ?? null, logo: s.logo_path ?? null, favicon: s.favicon_path ?? null };
}

export interface BrandingPayload {
  app_name: string;
  copyright_holder?: string;
  logo?: PickedFile | null;
  favicon?: PickedFile | null;
  remove_logo?: boolean;
  remove_favicon?: boolean;
}

export async function updateBrandingSettings(payload: BrandingPayload): Promise<BrandingSettings> {
  if (!payload.app_name.trim()) throw validationError('app_name', 'Enter the app name.');
  const updates: Row = { app_name: payload.app_name.trim(), copyright_holder: payload.copyright_holder?.trim() || payload.app_name.trim() };
  if (payload.logo) updates.logo_path = await uploadPublic(`brand/logo_${Date.now()}`, payload.logo);
  else if (payload.remove_logo) updates.logo_path = null;
  if (payload.favicon) updates.favicon_path = await uploadPublic(`brand/favicon_${Date.now()}`, payload.favicon);
  else if (payload.remove_favicon) updates.favicon_path = null;
  await svc.settings.updateAppSettings(updates);
  return getBrandingSettings();
}

// Colours ---------------------------------------------------------------------

export async function getColorSettings(): Promise<ColorSettings> {
  const s = await svc.settings.getAppSettings({ force: true });
  return {
    button_color: s.button_color || BUTTON_PRESETS[0].value,
    body_color: s.body_color || BODY_PRESETS[0].value,
    button_presets: BUTTON_PRESETS,
    body_presets: BODY_PRESETS,
  };
}

export async function updateColorSettings(payload: { button_color: string; body_color: string }): Promise<ColorSettings> {
  await svc.settings.updateAppSettings({ button_color: payload.button_color, body_color: payload.body_color });
  return getColorSettings();
}
