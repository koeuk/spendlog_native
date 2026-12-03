import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';

import { layout } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

import { Glass } from './Glass';
import { useHeaderCompact } from './Screen';
import { Txt } from './Txt';

interface HeaderProps {
  title: string;
  back?: boolean;
  right?: ReactNode;
  /** A larger, left-aligned title for a tab's root screen. */
  large?: boolean;
}

/** Every screen's title, set once: a label over the content, not a headline. */
export function Header({ title, back = false, right, large = false }: HeaderProps) {
  const theme = useTheme();
  const router = useRouter();
  const [actionWidth, setActionWidth] = useState(64);
  // Once the content scrolls, the bar slims down and frosts over what passes under it.
  const compact = useHeaderCompact();
  const barStyle = useAnimatedStyle(() => ({ height: interpolate(compact?.get() ?? 0, [0, 1], [52, 40]) }));
  const paneStyle = useAnimatedStyle(() => ({ opacity: compact?.get() ?? 0 }));
  const titleStyle = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(compact?.get() ?? 0, [0, 1], [1, 0.88]) }] }));
  const buttonsStyle = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(compact?.get() ?? 0, [0, 1], [1, 0.85]) }] }));

  if (large) {
    return (
      <View style={styles.large}>
        <Txt variant="title" numberOfLines={1} style={styles.grow}>
          {title}
        </Txt>
        {right}
      </View>
    );
  }

  return (
    <Animated.View style={[styles.bar, barStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: theme.surfaceStrong, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline },
          paneStyle,
        ]}
      />
      <Animated.View style={[styles.side, { width: actionWidth }, buttonsStyle]}>
        {back && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={12}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.6 }]}>
            <Glass interactive fill style={styles.round} />
            <ChevronLeft size={24} color={theme.text} />
          </Pressable>
        )}
      </Animated.View>
      <Animated.View style={[styles.title, titleStyle]}>
        <Txt variant="heading" numberOfLines={1} style={styles.titleText}>
          {title}
        </Txt>
      </Animated.View>
      <Animated.View
        onLayout={({ nativeEvent }) => setActionWidth(Math.max(64, Math.ceil(nativeEvent.layout.width)))}
        style={[styles.side, styles.right, buttonsStyle]}>
        {right}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.pageInset,
  },
  large: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.pageInset,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
  },
  grow: { flex: 1 },
  // Let text actions use their full width; mirror it on the left to center the title.
  side: { minWidth: 64, flexShrink: 0, flexDirection: 'row', alignItems: 'center' },
  right: { justifyContent: 'flex-end' },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: 20 },
  title: { flex: 1 },
  titleText: { textAlign: 'center' },
});
