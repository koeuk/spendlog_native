import { Moon, Sun } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';

import { useT } from '@/i18n';
import { useThemeStore } from '@/store/theme';
import { useTheme } from '@/theme/useTheme';

/** Flips between light and dark, from any screen's header. */
export function ThemeButton({ size = 34 }: { size?: number }) {
  const t = useT();
  const theme = useTheme();
  const setMode = useThemeStore((state) => state.setMode);
  const Icon = theme.isDark ? Sun : Moon;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={theme.isDark ? t('Light mode') : t('Dark mode')}
      hitSlop={6}
      onPress={() => setMode(theme.isDark ? 'light' : 'dark')}
      style={({ pressed }) => [styles.button, { width: size, height: size, opacity: pressed ? 0.6 : 1 }]}>
      <Icon size={22} color={theme.faint(0.6)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center' },
});
