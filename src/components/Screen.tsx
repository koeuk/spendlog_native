import { createContext, useCallback, useContext, useRef, type PropsWithChildren, type ReactNode } from 'react';
import {
  FlatList,
  type FlatListProps,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { layout } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

import { Backdrop } from './Glass';
import { useTabBarInset } from './TabBar';

interface ScreenProps extends PropsWithChildren {
  /** Wrap the content in a ScrollView. Lists bring their own scrolling. */
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Extra space at the bottom so the last row clears a floating button. */
  bottomInset?: number;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  keyboardShouldPersistTaps?: ScrollViewProps['keyboardShouldPersistTaps'];
  header?: ReactNode;
}

/** 0 at the top, 1 once the content has scrolled: the header shrinks to a thin bar. */
const HeaderScrollContext = createContext<SharedValue<number> | null>(null);

export function useHeaderCompact() {
  return useContext(HeaderScrollContext);
}

/** Hand to a list's `onScroll` (with `scrollEventThrottle={16}`) so the header follows it. */
export function useHeaderScroll() {
  const compact = useContext(HeaderScrollContext);
  const target = useRef(0);
  return useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!compact) return;
      const next = event.nativeEvent.contentOffset.y > 8 ? 1 : 0;
      if (target.current === next) return;
      target.current = next;
      compact.set(withTiming(next, { duration: 180 }));
    },
    [compact],
  );
}

/** The frame every screen sits in: the flat ground, safe at the top. */
export function Screen({
  children,
  scroll = false,
  refreshing = false,
  onRefresh,
  bottomInset = 0,
  padded = true,
  style,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
  header,
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const padding = padded ? layout.pageInset : 0;
  const compact = useSharedValue(0);

  if (!scroll) {
    return (
      <HeaderScrollContext.Provider value={compact}>
        <View style={[styles.root, { paddingTop: insets.top }, style]}>
          <Backdrop />
          {header}
          <View style={[styles.root, { paddingHorizontal: padding }, contentContainerStyle]}>{children}</View>
        </View>
      </HeaderScrollContext.Provider>
    );
  }

  return (
    <HeaderScrollContext.Provider value={compact}>
      <View style={[styles.root, { paddingTop: insets.top }, style]}>
        <Backdrop />
        {header}
        <ScrollBody
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          contentContainerStyle={[
            {
              paddingHorizontal: padding,
              paddingBottom: bottomInset + tabBarInset + 24,
            },
            contentContainerStyle,
          ]}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} /> : undefined}
        >
          {children}
        </ScrollBody>
      </View>
    </HeaderScrollContext.Provider>
  );
}

/** The screen's ScrollView, reporting its offset to the header above it. */
function ScrollBody(props: ScrollViewProps) {
  const onScroll = useHeaderScroll();
  return <ScrollView {...props} onScroll={onScroll} scrollEventThrottle={16} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});

/** A FlatList inside a Screen whose scrolling slims the header. */
export function ScreenList<T>(props: FlatListProps<T>) {
  const onScroll = useHeaderScroll();
  return <FlatList {...props} onScroll={onScroll} scrollEventThrottle={16} />;
}
