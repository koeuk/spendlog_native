import { Eye, EyeOff } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';

import { useT } from '@/i18n';
import { useAmountsStore, useCardHidden, type AmountCard } from '@/store/amounts';
import { useTheme } from '@/theme/useTheme';

/**
 * A small eye that hides or shows one card's amounts. While the dashboard's
 * switch for all amounts is on, it shows them hidden and does nothing.
 */
export function AmountEye({ card, size = 16, color }: { card: AmountCard; size?: number; color?: string }) {
  const t = useT();
  const theme = useTheme();
  const hidden = useCardHidden(card);
  const allHidden = useAmountsStore((state) => state.hidden);
  const toggleCard = useAmountsStore((state) => state.toggleCard);
  const Icon = hidden ? EyeOff : Eye;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hidden ? t('Show amount') : t('Hide amount')}
      accessibilityState={{ disabled: allHidden }}
      disabled={allHidden}
      hitSlop={10}
      onPress={() => toggleCard(card)}
      style={({ pressed }) => [styles.eye, { opacity: allHidden ? 0.35 : pressed ? 0.5 : 1 }]}>
      <Icon size={size} color={color ?? theme.faint(0.45)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  eye: { padding: 2 },
});
