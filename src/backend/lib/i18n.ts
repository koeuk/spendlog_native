import { t } from '@/i18n';
import { useLocaleStore } from '@/store/locale';

/** The web app's `trans`: English key in, current-locale string out. */
export function trans(key: string, replace: Record<string, string | number> = {}): string {
  return t(key, replace);
}

/** A `{ en, km }` JSON field (or its string form) read in the current locale. */
export function localized(field: unknown): string {
  if (!field) return '';
  const locale = useLocaleStore.getState().locale;
  const pick = (obj: Record<string, unknown>) => {
    const value = obj[locale] || obj.en || Object.values(obj)[0] || '';
    return typeof value === 'string' ? value.trim() : value ? String(value) : '';
  };
  if (typeof field === 'string') {
    const trimmed = field.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') return pick(parsed as Record<string, unknown>);
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  if (typeof field === 'object') return pick(field as Record<string, unknown>);
  return String(field).trim();
}
