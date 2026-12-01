import { svc } from '@/backend';
import type { Branding, Currency, MoneySettings } from '@/types/api';

import { PLAIN_BODIES, STOCK_BUTTON } from '../presets';

const STOCK_BRANDING: Branding = {
  name: 'SpendLog',
  copyright: 'SpendLog',
  logo: null,
  favicon: null,
  button_color: '#2F6B3D',
  branded: false,
  body_color: '#ffffff',
  plain_background: false,
};

/** What the app is painted with, from the shared `app_settings` row. */
export async function getBranding(): Promise<Branding> {
  const s = await svc.settings.getAppSettings({ force: true }).catch(() => null);
  if (!s) return STOCK_BRANDING;
  const button = String(s.button_color || STOCK_BUTTON).toLowerCase();
  const body = String(s.body_color || '#f8fafc').toLowerCase();
  return {
    name: s.app_name || 'SpendLog',
    copyright: s.copyright_holder || s.app_name || 'SpendLog',
    logo: s.logo_path ?? null,
    favicon: s.favicon_path ?? null,
    button_color: button,
    // At the stock colour the app keeps its own accent.
    branded: button !== STOCK_BUTTON,
    body_color: body,
    plain_background: !PLAIN_BODIES.has(body),
  };
}

/** The rate and default currency. */
export async function getMoneySettings(): Promise<MoneySettings> {
  const s = await svc.settings.getAppSettings();
  return { khr_per_usd: Number(s?.khr_per_usd) || 4000, default_currency: (s?.default_currency as Currency) || 'USD' };
}
