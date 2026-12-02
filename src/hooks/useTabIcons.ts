import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';

import { DESTINATIONS } from '@/components/TabBar';

export type TabIconImages = Record<string, { default: ImageSourcePropType; selected: ImageSourcePropType }>;

/**
 * iOS 26 repaints template tab icons in its own colour. Drawing each Ionicons
 * glyph to an image (idle glyph in the idle colour, filled glyph in the
 * selected colour) and passing them with `renderingMode="original"` keeps ours.
 *
 * Null until every image is drawn, or if drawing fails — the caller then falls
 * back to SF Symbols.
 */
export function useTabIcons(colors: { selected: string; idle: string }): TabIconImages | null {
  const [icons, setIcons] = useState<{ key: string; images: TabIconImages } | null>(null);
  const key = `${colors.selected}|${colors.idle}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      DESTINATIONS.map(async (d) => {
        const [idle, selected] = await Promise.all([
          Ionicons.getImageSource(d.icon, 24, colors.idle),
          Ionicons.getImageSource(d.activeIcon, 24, colors.selected),
        ]);
        if (!idle || !selected) throw new Error('icon');
        return [d.name, { default: idle, selected }] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) setIcons({ key, images: Object.fromEntries(entries) });
      })
      .catch(() => {
        if (!cancelled) setIcons(null);
      });
    return () => {
      cancelled = true;
    };
  }, [key, colors.idle, colors.selected]);

  // Images drawn for the other theme are stale: fall back until the new set is ready.
  return icons?.key === key ? icons.images : null;
}
