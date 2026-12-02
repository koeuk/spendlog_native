import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/useTheme';

/** Checked once: true on iOS 26+, where the system draws real Liquid Glass. */
const NATIVE_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

interface LiquidGlassProps {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Let the system glass react to touch (the iOS 26 press "squish"). */
  interactive?: boolean;
}

/**
 * The iOS 26 material, as close as each platform allows:
 * - iOS 26+: the system's own Liquid Glass (`expo-glass-effect`).
 * - Older iOS and web: a frosted blur with a light rim.
 * - Android: a translucent surface with the same rim — Android blur is too
 *   costly behind an always-visible bar.
 */
export function LiquidGlass({ style, children, interactive = false }: LiquidGlassProps) {
  const theme = useTheme();
  const rim = theme.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.7)';

  if (NATIVE_GLASS) {
    return (
      <GlassView style={[styles.clip, style]} glassEffectStyle="regular" isInteractive={interactive} colorScheme={theme.isDark ? 'dark' : 'light'}>
        {children}
      </GlassView>
    );
  }

  if (Platform.OS === 'android') {
    return (
      <View style={[styles.clip, { backgroundColor: theme.isDark ? 'rgba(38,38,40,0.94)' : 'rgba(255,255,255,0.94)', borderColor: rim }, styles.rim, style]}>
        {children}
      </View>
    );
  }

  return (
    <View style={[styles.clip, styles.rim, { borderColor: rim }, style]}>
      <BlurView intensity={theme.isDark ? 50 : 70} tint={theme.isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.isDark ? 'rgba(30,30,32,0.35)' : 'rgba(255,255,255,0.45)' }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  rim: { borderWidth: StyleSheet.hairlineWidth },
});
