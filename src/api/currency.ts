import { settingsService } from '@/backend/services/settings';
import type { Currency } from '@/types/api';

import { validationError } from './client';

/**
 * Amounts are stored in dollars. Riel typed into a form is converted here at
 * the admin's `khr_per_usd`, the job the Laravel API used to do server-side.
 */
export async function toUsd(amount: string | number, currency: Currency = 'USD', field = 'amount'): Promise<number> {
  const value = Number(String(amount).replace(/,/g, ''));
  if (!Number.isFinite(value) || value <= 0) throw validationError(field, 'Enter an amount greater than zero.');
  if (currency !== 'KHR') return Math.round(value * 10000) / 10000;
  const settings = await settingsService.getAppSettings();
  const rate = Number(settings?.khr_per_usd) || 4000;
  return Math.round((value / rate) * 10000) / 10000;
}
