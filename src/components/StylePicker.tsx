import { Check } from 'lucide-react-native';
import { createElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { categoryIcon } from '@/components/icons';
import { Txt } from '@/components/Txt';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/useTheme';
import { CATEGORY_COLORS, CATEGORY_ICONS, categoryColor } from '@/utils/categoryStyle';
import { rgba } from '@/utils/color';

interface StylePickerProps {
  color: string;
  icon: string | null;
  onColor: (color: string) => void;
  onIcon: (icon: string) => void;
}

/** The ten category colours and the shared icon set, for anything styled like a category. */
export function StylePicker({ color, icon, onColor, onIcon }: StylePickerProps) {
  const t = useT();
  const theme = useTheme();
  const tint = categoryColor(color);
  return (
    <>
      <Txt variant="label" faint={0.7} style={styles.label}>
        {t('Colour')}
      </Txt>
      <View style={styles.swatches}>
        {CATEGORY_COLORS.map((name) => {
          const active = name === color;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t(name)}
              onPress={() => onColor(name)}
              style={[styles.swatch, { backgroundColor: categoryColor(name) }, active && { borderColor: theme.text }]}>
              {active ? <Check size={16} color="#FFFFFF" strokeWidth={3} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Txt variant="label" faint={0.7} style={styles.label}>
        {t('Icon')}
      </Txt>
      <View style={styles.icons}>
        {CATEGORY_ICONS.map((name) => {
          const active = name === icon;
          return (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={name}
              onPress={() => onIcon(name)}
              style={[styles.iconCell, { backgroundColor: active ? rgba(tint, 0.18) : theme.faint(0.05), borderColor: active ? tint : 'transparent' }]}>
              {createElement(categoryIcon(name), { size: 20, color: active ? tint : theme.faint(0.6), strokeWidth: 2 })}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  label: { marginLeft: 12 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconCell: { width: 44, height: 44, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
