import type { Currency } from '@/types/api';

export interface QuickDraft {
  item: string;
  price: string;
  currency: Currency;
  spent_on?: string;
  category_uuid?: string | null;
}

/**
 * "coffee 2.5", "$5 lunch", "noodles 8000r", "tuk tuk ៛6000" → item + price.
 * The on-device reading, used when the AI quick entry is unavailable.
 */
export function parseQuickEntry(text: string, fallbackCurrency: Currency = 'USD'): QuickDraft | null {
  const input = text.trim();
  if (!input) return null;
  const match = input.match(/(\$|៛|usd\s*)?(\d[\d,]*(?:\.\d+)?)\s*(\$|usd|khr|riel|r|៛)?(?=\s|$)/i);
  if (!match) return null;
  const amount = Number(match[2].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const marker = `${match[1] ?? ''}${match[3] ?? ''}`.toLowerCase();
  const currency: Currency = /៛|khr|riel|r/.test(marker) ? 'KHR' : /\$|usd/.test(marker) ? 'USD' : fallbackCurrency;
  const item = `${input.slice(0, match.index)} ${input.slice((match.index ?? 0) + match[0].length)}`
    .replace(/\b(on|for|at)\b\s*$/i, '')
    .replace(/^\s*(spent|paid)\b/i, '')
    .replace(/^\s*(on|for|at)\b/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!item) return null;
  return { item: item.charAt(0).toUpperCase() + item.slice(1), price: String(amount), currency };
}
