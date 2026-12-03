import type { PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space } from '@/theme/tokens';

import { Glass } from './Glass';

interface CardProps extends PropsWithChildren {
  style?: StyleProp<ViewStyle>;
  /** Rows in a list are short and stack tightly, so they round a step less. */
  row?: boolean;
  padded?: boolean;
  /** A flat fill instead of glass, so a colour (the accent) shows true, like the Home balance card. */
  solid?: boolean;
}

/** A pane of liquid glass over the ground. */
export function Card({ children, style, row = false, padded = true, solid = false }: CardProps) {
  const cardStyle = [styles.card, { borderRadius: row ? radius.row : radius.card }, padded && { padding: space.lg }, solid && styles.solid, style];
  if (solid) return <View style={cardStyle}>{children}</View>;
  return <Glass style={cardStyle}>{children}</Glass>;
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  solid: { borderWidth: StyleSheet.hairlineWidth },
});
