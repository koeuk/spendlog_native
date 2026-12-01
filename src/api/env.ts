/**
 * Asset URLs (logo, avatars, receipts) come from Supabase Storage and are
 * already absolute and public, so they pass through unchanged. Kept as a
 * function so callers have one place to adjust if storage moves.
 */
export function assetUrl(url: string | null | undefined): string | null {
  return url || null;
}
