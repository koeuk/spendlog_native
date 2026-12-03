import { Ionicons } from "@expo/vector-icons";
import { selectionAsync } from "expo-haptics";
import { usePathname, useRouter } from "expo-router";
import type { Tabs } from "expo-router/js-tabs";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutRectangle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { AndroidSymbol } from "expo-symbols";
import type { SFSymbol } from "sf-symbols-typescript";

import { useT } from "@/i18n";
import { useTheme } from "@/theme/useTheme";

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];
export type IconName = keyof typeof Ionicons.glyphMap;

/* ───────────── Shared by the native tab bar and the web dock ───────────── */

export interface Destination {
  /** The route under `(app)`. */
  name: string;
  label: string;
  /** Outline while idle, filled when selected. */
  icon: IconName;
  activeIcon: IconName;
  /** SF Symbol fallback (iOS) until the Ionicons images are drawn. */
  sf: { default: SFSymbol; selected: SFSymbol };
  /** Material Symbol (Android). */
  md: AndroidSymbol;
}

export const MENU_ROUTE = "(profile)";

export const DESTINATIONS: Destination[] = [
  {
    name: "(dashboard)",
    label: "Home",
    icon: "home-outline",
    activeIcon: "home",
    sf: { default: "house", selected: "house.fill" },
    md: "home",
  },
  {
    name: "expenses",
    label: "Expenses",
    icon: "receipt-outline",
    activeIcon: "receipt",
    sf: {
      default: "list.bullet.rectangle",
      selected: "list.bullet.rectangle.fill",
    },
    md: "receipt_long",
  },
  {
    name: "budgets",
    label: "Budgets",
    icon: "wallet-outline",
    activeIcon: "wallet",
    sf: { default: "wallet.pass", selected: "wallet.pass.fill" },
    md: "account_balance_wallet",
  },
  {
    name: "income",
    label: "Income",
    icon: "cash-outline",
    activeIcon: "cash",
    sf: { default: "banknote", selected: "banknote.fill" },
    md: "payments",
  },
  // Not a page: pressing it opens the module menu sheet and the current screen stays.
  {
    name: MENU_ROUTE,
    label: "Menu",
    icon: "apps-outline",
    activeIcon: "apps",
    sf: { default: "square.grid.2x2", selected: "square.grid.2x2.fill" },
    md: "apps",
  },
];

/** Menu destinations pushed inside the dashboard stack; Menu lights up while one is open. */
export const MENU_SCREENS = [
  "savings",
  "reports",
  "recurring",
  "borrowings",
  "habits",
  "notes",
  "chat",
];

/** The tab colours: navy on light, soft blue on dark. */
export function tabColors(isDark: boolean) {
  return isDark
    ? { selected: "#8FB3FF", idle: "#A3A3A3" }
    : { selected: "#081D58", idle: "#5C5C5C" };
}

/* ───────────── Clearance ───────────── */

const DOCK_HEIGHT = 60;
const DOCK_GAP = 6;
/** Bottom padding scrolling screens add so the last row clears the web dock. */
export const BOTTOM_NAV_CLEARANCE = DOCK_HEIGHT + DOCK_GAP + 12;

function dockBottom(bottomInset: number) {
  return bottomInset * 0.4 + DOCK_GAP;
}

/**
 * Room content must leave at the bottom.
 * - Web: the floating dock.
 * - iOS: the system bar floats over content (scroll views inset themselves), so
 *   this mainly lifts floating buttons above it.
 * - Android: the system bar sits below the content, so nothing.
 */
export function useTabBarClearance() {
  const insets = useSafeAreaInsets();
  if (Platform.OS === "web") return BOTTOM_NAV_CLEARANCE + insets.bottom * 0.4;
  if (Platform.OS === "ios") return 50 + insets.bottom;
  return 0;
}

export const TabBarInsetContext = createContext(0);

export function useTabBarInset() {
  return useContext(TabBarInsetContext);
}

/* ───────────── Web dock ───────────── */

/** Whether the menu sheet is up: while it is, Menu holds the lens. */
let menuOpenFlag = false;
const menuListeners = new Set<() => void>();
export function setMenuOpen(open: boolean) {
  if (menuOpenFlag === open) return;
  menuOpenFlag = open;
  menuListeners.forEach((listener) => listener());
}
function subscribeMenu(listener: () => void) {
  menuListeners.add(listener);
  return () => menuListeners.delete(listener);
}
const getMenuOpen = () => menuOpenFlag;

interface Props extends TabBarProps {
  onMenu: () => void;
}

const LENS_SPRING = { damping: 18, stiffness: 220, overshootClamping: true };

/**
 * The web dock: a floating frosted capsule with a glass lens behind the
 * selected tab. Drag sideways across it to move the lens. (iOS and Android use
 * the system tab bar instead — see `app/(app)/_layout.tsx`.)
 */
export function TabBar({ state, emitter, navigateToTab, onMenu }: Props) {
  const menuOpen = useSyncExternalStore(subscribeMenu, getMenuOpen, getMenuOpen);
  const theme = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const compact = screenWidth < 360;
  const pathname = usePathname();
  const router = useRouter();
  const focused = state.routes[state.index];
  const onMenuScreen = MENU_SCREENS.some(
    (name) => pathname === `/${name}` || pathname.startsWith(`/${name}/`),
  );
  const activeName = menuOpen || onMenuScreen ? MENU_ROUTE : focused?.name;
  const activeIndex = Math.max(
    0,
    DESTINATIONS.findIndex((d) => d.name === activeName),
  );
  const colors = tabColors(theme.isDark);
  const idle = theme.isDark ? "rgba(248,250,252,0.55)" : "rgba(37,60,125,0.55)";

  const [layouts, setLayouts] = useState<Record<number, LayoutRectangle>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const shown = dragIndex ?? activeIndex;
  const lensX = useSharedValue(0);
  const lensW = useSharedValue(0);
  const lensScale = useSharedValue(1);

  useEffect(() => {
    const box = layouts[shown];
    if (!box) return;
    lensX.set(withSpring(box.x, LENS_SPRING));
    lensW.set(withSpring(box.width, LENS_SPRING));
    lensScale.set(
      withSequence(
        withTiming(1.08, { duration: 110 }),
        withSpring(1, LENS_SPRING),
      ),
    );
  }, [shown, layouts, lensX, lensW, lensScale]);

  const lensStyle = useAnimatedStyle(() => ({
    width: lensW.get(),
    transform: [{ translateX: lensX.get() }, { scale: lensScale.get() }],
  }));

  function select(index: number) {
    const destination = DESTINATIONS[index];
    if (!destination) return;
    if (index !== activeIndex && Platform.OS !== "web")
      void selectionAsync().catch(() => {});
    if (destination.name === MENU_ROUTE) {
      onMenu();
      return;
    }
    const route = state.routes.find(
      (candidate) => candidate.name === destination.name,
    );
    if (!route) return;
    const event = emitter.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (event.defaultPrevented) return;
    if (route.key !== focused?.key) navigateToTab(route.key);
    else if (destination.name === "(dashboard)" && onMenuScreen)
      router.dismissTo("/");
  }

  function longPress(index: number) {
    const route = state.routes.find(
      (candidate) => candidate.name === DESTINATIONS[index]?.name,
    );
    if (route) emitter.emit({ type: "tabLongPress", target: route.key });
  }

  // Drag sideways across the dock: the lens follows the finger, release selects.
  const indexAt = (x: number) => {
    const hit = Object.entries(layouts).find(
      ([, box]) => x >= box.x && x <= box.x + box.width,
    );
    return hit ? Number(hit[0]) : null;
  };
  const drag = Gesture.Pan()
    .runOnJS(true)
    // Claim only sideways drags (|dx| > 4 and wider than tall), so taps and scrolls pass through.
    .activeOffsetX([-4, 4])
    .failOffsetY([-8, 8])
    .onUpdate((e) => setDragIndex(indexAt(e.x)))
    .onEnd((e) => {
      const index = indexAt(e.x);
      if (index !== null) select(index);
    })
    .onFinalize(() => setDragIndex(null));

  return (
    <GestureDetector gesture={drag}>
      <View
        style={[
          styles.dock,
          {
            left: compact ? 8 : 16,
            right: compact ? 8 : 16,
            bottom: dockBottom(insets.bottom),
            borderColor: theme.isDark
              ? "rgba(255,255,255,0.12)"
              : "rgba(255,255,255,0.7)",
            backgroundColor: theme.isDark
              ? "rgba(30,38,56,0.86)"
              : "rgba(243,245,250,0.82)",
          },
          // Web CSS: a real backdrop blur, and a boxShadow that does not show through the glass.
          {
            backdropFilter: "blur(24px) saturate(180%)",
            boxShadow: theme.isDark
              ? "0 10px 36px rgba(0,0,0,0.45)"
              : "0 8px 36px rgba(15,23,42,0.12)",
          } as object,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.lens,
            theme.isDark
              ? {
                  backgroundColor: "rgba(143,179,255,0.16)",
                  borderColor: "rgba(143,179,255,0.32)",
                }
              : {
                  backgroundColor: "rgba(255,255,255,0.62)",
                  borderColor: "rgba(255,255,255,0.95)",
                },
            {
              boxShadow:
                "0 6px 16px rgba(15,23,42,0.16), 0 1px 3px rgba(15,23,42,0.08), inset 0 1px 0 #fff, inset 0 -1px 0 rgba(255,255,255,0.45)",
            } as object,
            lensStyle,
          ]}
        />
        {DESTINATIONS.map((destination, index) => (
          <DockItem
            key={destination.name}
            destination={destination}
            label={t(destination.label)}
            active={shown === index}
            compact={compact}
            selectedColor={colors.selected}
            idleColor={idle}
            onLayout={(box) =>
              setLayouts((current) =>
                current[index]?.x === box.x &&
                current[index]?.width === box.width
                  ? current
                  : { ...current, [index]: box },
              )
            }
            onPress={() => select(index)}
            onLongPress={() => longPress(index)}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

interface DockItemProps {
  destination: Destination;
  label: string;
  active: boolean;
  compact: boolean;
  selectedColor: string;
  idleColor: string;
  onLayout: (box: LayoutRectangle) => void;
  onPress: () => void;
  onLongPress: () => void;
}

function DockItem({
  destination,
  label,
  active,
  compact,
  selectedColor,
  idleColor,
  onLayout,
  onPress,
  onLongPress,
}: DockItemProps) {
  const theme = useTheme();
  const opacity = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const color = active ? selectedColor : idleColor;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onLayout={(e) => onLayout(e.nativeEvent.layout)}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => opacity.set(withTiming(0.72, { duration: 70 }))}
      onPressOut={() => opacity.set(withTiming(1, { duration: 70 }))}
      style={styles.item}
    >
      <Animated.View style={[styles.itemInner, pressStyle]}>
        <View style={styles.iconBox}>
          <Ionicons
            name={active ? destination.activeIcon : destination.icon}
            size={22}
            color={color}
          />
        </View>
        <Animated.Text
          numberOfLines={1}
          style={[
            styles.label,
            { color, fontFamily: theme.font(active ? "semibold" : "medium") },
            compact ? styles.labelCompact : null,
          ]}
        >
          {label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    height: DOCK_HEIGHT,
    padding: 4,
    borderRadius: 31,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "stretch",
  },
  lens: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: 26,
    borderWidth: 1,
  },
  item: { flex: 1, minWidth: 0 },
  itemInner: { flex: 1, alignItems: "center", justifyContent: "center" },
  iconBox: {
    width: 24,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: -0.1,
    marginTop: 1,
    textAlign: "center",
  },
  labelCompact: { fontSize: 9.5, letterSpacing: -0.3 },
});
