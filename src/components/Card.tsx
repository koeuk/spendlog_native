import type { PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

interface CardProps extends PropsWithChildren {
  style?: StyleProp<ViewStyle>;
  /** Rows in a list are short and stack tightly, so they round a step less. */
  row?: boolean;
  padded?: boolean;
}

/**
 * A flat, soft white pane over the ground (not glass), so cards and list rows
 * look the same on every platform. Pass a backgroundColor in `style` to colour one.
 */
export function Card({ children, style, row = false, padded = true }: CardProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          borderRadius: row ? radius.row : radius.card,
          backgroundColor: theme.isDark ? theme.surface : 'rgba(255, 255, 255, 0.9)',
          borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)',
        },
        padded && { padding: space.lg },
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
