import { requireUserId } from '@/backend/lib/authUser';
import { supabase } from '@/backend/lib/supabase';
import { svc } from '@/backend';
import type { Currency, Preferences, UserPreferences } from '@/types/api';

import { BODY_PRESETS, BUTTON_PRESETS } from '../presets';

/** The signed-in account's own currency and colours, with the swatches to offer. */
export async function getPreferences(): Promise<Preferences> {
  const userId = await requireUserId();
  const [{ data, error }, settings] = await Promise.all([
    supabase.from('users').select('preferred_currency, button_color, body_color').eq('id', userId).single(),
    svc.settings.getAppSettings(),
  ]);
  if (error) throw error;
  const currency = (data.preferred_currency as Currency) ?? null;
  return {
    currency,
    button_color: data.button_color ?? null,
    body_color: data.body_color ?? null,
    default_currency: currency ?? ((settings?.default_currency as Currency) || 'USD'),
    button_presets: BUTTON_PRESETS,
    body_presets: BODY_PRESETS,
  };
}

/** Only the fields sent change; null goes back to following the app. */
export async function updatePreferences(payload: Partial<UserPreferences>): Promise<Preferences> {
  const userId = await requireUserId();
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (payload.currency !== undefined) updates.preferred_currency = payload.currency;
  if (payload.button_color !== undefined) updates.button_color = payload.button_color;
  if (payload.body_color !== undefined) updates.body_color = payload.body_color;
  const { error } = await supabase.from('users').update(updates).eq('id', userId);
  if (error) throw error;
  return getPreferences();
}
