import { Ionicons } from '@expo/vector-icons';
import { selectionAsync } from 'expo-haptics';
import { usePathname, useRouter } from 'expo-router';
import type { Tabs } from 'expo-router/js-tabs';
import { createContext, useContext, useEffect, type ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { layout } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';


type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

type IconName = keyof typeof Ionicons.glyphMap;

interface Destination {
  name: string;
  label: string;
  /** Outline while inactive, filled once active — the hrsystem-mobile tab style. */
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
// These menu destinations are pushed inside the dashboard stack.
const MENU_SCREENS = ['savings', 'income', 'recurring', 'borrowings', 'habits', 'notes', 'chat'];

function bottomPadding(bottomInset: number) {
  return Math.max(bottomInset, Platform.OS === 'android' ? 8 : 0);
}

/** Room scrollable content needs to clear the bottom bar and safe area. */
export function useTabBarClearance() {
  const insets = useSafeAreaInsets();
  return layout.tabBarHeight + bottomPadding(insets.bottom) + 8;
}

export const TabBarInsetContext = createContext(0);

export function useTabBarInset() {
  return useContext(TabBarInsetContext);
}

interface Props extends TabBarProps {
  onMenu: () => void;
}

/** Full-width bottom navigation with rounded top corners and icon-sized active pills. */
export function TabBar({ state, emitter, navigateToTab, onMenu }: Props) {
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const focused = state.routes[state.index];
  const pathname = usePathname();
  const router = useRouter();
  const onMenuScreen = MENU_SCREENS.some((name) => pathname === `/${name}` || pathname.startsWith(`/${name}/`));
  const activeName = onMenuScreen ? MENU_ROUTE : focused?.name;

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
    <View pointerEvents="box-none" style={styles.host}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.surface,
            paddingBottom: bottomPadding(insets.bottom),
            paddingLeft: 12 + insets.left,
            paddingRight: 12 + insets.right,
          },
        ]}>
        {[...DESTINATIONS, MENU_DESTINATION].map((destination) => (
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
  const inactive = theme.isDark ? theme.faint(0.6) : '#64748B';
  const accent = theme.accent;

  useEffect(() => {
    progress.set(withTiming(active ? 1 : 0, { duration: 220 }));
  }, [active, progress]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scale: 0.6 + progress.get() * 0.4 }],
  }));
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
      <View style={styles.iconContainer}>
        <Animated.View
          pointerEvents="none"
          style={[styles.activeIndicator, { backgroundColor: theme.accentSoft }, indicatorStyle]}
        />
        <Animated.View style={[styles.icon, activeIconStyle]}>
          <Ionicons name={destination.activeIcon} size={24} color={accent} />
        </Animated.View>
        <Animated.View style={[styles.icon, inactiveIconStyle]}>
          <Ionicons name={destination.icon} size={24} color={inactive} />
        </Animated.View>
      </View>
      <Animated.Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={[styles.label, { fontFamily: theme.font(active ? 'semibold' : 'medium') }, labelStyle]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 6,
    paddingHorizontal: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    ...Platform.select({
      web: { boxShadow: '0 -3px 16px rgba(15, 23, 42, 0.08)' },
      default: {
        shadowColor: '#0F172A',
        shadowOpacity: 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: -3 },
        elevation: 12,
      },
    }),
  },
  item: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    minHeight: layout.tabBarHeight - 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
    paddingBottom: 2,
  },
  itemPressed: { opacity: 0.65 },
  iconContainer: {
    width: 48,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  activeIndicator: { position: 'absolute', width: 48, height: 32, borderRadius: 16 },
  icon: { position: 'absolute' },
  label: { fontSize: 11, marginTop: 1, paddingHorizontal: 2, textAlign: 'center' },
});
