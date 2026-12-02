import { Ionicons } from '@expo/vector-icons';
import { selectionAsync } from 'expo-haptics';
import { usePathname, useRouter } from 'expo-router';
import type { Tabs } from 'expo-router/js-tabs';
import { createContext, useContext, useEffect, useState, type ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/useTheme';

import { LiquidGlass } from './LiquidGlass';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
type IconName = keyof typeof Ionicons.glyphMap;

interface Destination {
  name: string;
  label: string;
  /** Outline while inactive, filled once active. */
  icon: IconName;
  activeIcon: IconName;
}

const DESTINATIONS: Destination[] = [
  { name: '(dashboard)', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'expenses', label: 'Expenses', icon: 'receipt-outline', activeIcon: 'receipt' },
  { name: 'budgets', label: 'Budgets', icon: 'wallet-outline', activeIcon: 'wallet' },
  { name: 'reports', label: 'Reports', icon: 'bar-chart-outline', activeIcon: 'bar-chart' },
];

const MENU_ROUTE = '(profile)';
const MENU_DESTINATION: Destination = { name: MENU_ROUTE, label: 'Menu', icon: 'grid-outline', activeIcon: 'grid' };
const ALL = [...DESTINATIONS, MENU_DESTINATION];
// These menu destinations are pushed inside the dashboard stack.
const MENU_SCREENS = ['savings', 'income', 'recurring', 'borrowings', 'habits', 'notes', 'chat'];

/** The floating capsule (iOS 26 "Liquid Glass" tab bar). */
const BAR_HEIGHT = 60;
const BAR_SIDE = 16;
/** The lens inset inside the capsule. */
const LENS_INSET = 4;

/** How far the capsule floats above the bottom edge: inside the home-indicator area, never flush. */
function floatOffset(bottomInset: number) {
  return Math.max(bottomInset - 14, 12);
}

/** Room scrollable content needs to clear the floating bar. */
export function useTabBarClearance() {
  const insets = useSafeAreaInsets();
  return BAR_HEIGHT + floatOffset(insets.bottom) + 12;
}

export const TabBarInsetContext = createContext(0);

export function useTabBarInset() {
  return useContext(TabBarInsetContext);
}

interface Props extends TabBarProps {
  onMenu: () => void;
}

/**
 * The iOS 26 tab bar: one floating glass capsule, inset from the screen edges,
 * with a glass lens that springs to the selected tab. Content scrolls beneath it.
 */
export function TabBar({ state, emitter, navigateToTab, onMenu }: Props) {
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const focused = state.routes[state.index];
  const pathname = usePathname();
  const router = useRouter();
  const onMenuScreen = MENU_SCREENS.some((name) => pathname === `/${name}` || pathname.startsWith(`/${name}/`));
  const activeName = onMenuScreen ? MENU_ROUTE : focused?.name;
  const activeIndex = Math.max(0, ALL.findIndex((d) => d.name === activeName));

  const [width, setWidth] = useState(0);
  const slot = width > 0 ? (width - LENS_INSET * 2) / ALL.length : 0;
  const lensX = useSharedValue(0);

  useEffect(() => {
    if (slot > 0) lensX.set(withSpring(LENS_INSET + activeIndex * slot, { damping: 18, stiffness: 220, mass: 0.7 }));
  }, [activeIndex, slot, lensX]);

  const lensStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lensX.get() }] }));

  function select(destination: Destination) {
    if (Platform.OS !== 'web') void selectionAsync().catch(() => {});
    if (destination.name === MENU_ROUTE) {
      onMenu();
      return;
    }
    const route = state.routes.find((candidate) => candidate.name === destination.name);
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) return;
    if (route.key !== focused?.key) navigateToTab(route.key);
    else if (destination.name === '(dashboard)' && onMenuScreen) router.dismissTo('/');
  }

  function longPress(destination: Destination) {
    const route = state.routes.find((candidate) => candidate.name === destination.name);
    if (route) emitter.emit({ type: 'tabLongPress', target: route.key });
  }

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: floatOffset(insets.bottom), left: BAR_SIDE + insets.left, right: BAR_SIDE + insets.right }]}>
      <View style={styles.shadow}>
        <LiquidGlass style={styles.capsule}>
          <View style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            {slot > 0 ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.lens,
                  { width: slot, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.07)' },
                  lensStyle,
                ]}
              />
            ) : null}
            {ALL.map((destination) => (
              <TabItem
                key={destination.name}
                destination={destination}
                label={t(destination.label)}
                active={activeName === destination.name}
                onPress={() => select(destination)}
                onLongPress={() => longPress(destination)}
              />
            ))}
          </View>
        </LiquidGlass>
      </View>
    </View>
  );
}

interface TabItemProps {
  destination: Destination;
  label: string;
  active: boolean;
  onPress: () => void;
  onLongPress: () => void;
}

function TabItem({ destination, label, active, onPress, onLongPress }: TabItemProps) {
  const theme = useTheme();
  const progress = useSharedValue(active ? 1 : 0);
  const inactive = theme.isDark ? 'rgba(255,255,255,0.72)' : 'rgba(30,41,59,0.72)';
  const accent = theme.accent;

  useEffect(() => {
    progress.set(withTiming(active ? 1 : 0, { duration: 200 }));
  }, [active, progress]);

  const activeIconStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const inactiveIconStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }));
  const labelStyle = useAnimatedStyle(() => ({ color: interpolateColor(progress.get(), [0, 1], [inactive, accent]) }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}>
      <View style={styles.iconBox}>
        <Animated.View style={[styles.icon, activeIconStyle]}>
          <Ionicons name={destination.activeIcon} size={22} color={accent} />
        </Animated.View>
        <Animated.View style={[styles.icon, inactiveIconStyle]}>
          <Ionicons name={destination.icon} size={22} color={inactive} />
        </Animated.View>
      </View>
      <Animated.Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={[styles.label, { fontFamily: theme.font(active ? 'semibold' : 'medium') }, labelStyle]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute' },
  shadow: {
    borderRadius: BAR_HEIGHT / 2,
    ...Platform.select({
      web: { boxShadow: '0 8px 28px rgba(15, 23, 42, 0.18)' },
      default: {
        shadowColor: '#0F172A',
        shadowOpacity: 0.16,
        shadowRadius: 20,
        shadowOffset: { width: 0, height: 8 },
        elevation: 10,
      },
    }),
  },
  capsule: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: LENS_INSET },
  lens: {
    position: 'absolute',
    left: 0,
    top: LENS_INSET,
    bottom: LENS_INSET,
    borderRadius: (BAR_HEIGHT - LENS_INSET * 2) / 2,
  },
  item: { flex: 1, minWidth: 0, height: BAR_HEIGHT - LENS_INSET * 2, alignItems: 'center', justifyContent: 'center' },
  itemPressed: { opacity: 0.6, transform: [{ scale: 0.94 }] },
  iconBox: { width: 26, height: 24, alignItems: 'center', justifyContent: 'center' },
  icon: { position: 'absolute' },
  label: { fontSize: 10.5, marginTop: 2, paddingHorizontal: 2, textAlign: 'center' },
});
