import { BottomSheetBackdrop, BottomSheetModal, BottomSheetScrollView, useBottomSheetTimingConfigs, type BottomSheetBackdropProps, type BottomSheetBackgroundProps } from '@gorhom/bottom-sheet';
import { GlassView } from 'expo-glass-effect';
import type { ReactNode, RefObject } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { layout, radius } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

import { LIQUID_GLASS } from './Glass';
import { Txt } from './Txt';

export type SheetRef = RefObject<BottomSheetModal | null>;

/** A handle for presenting and dismissing one sheet. */
export function useSheet() {
  const ref = useRef<BottomSheetModal>(null);
  // Stable across renders, so callers can memoize what they build on it.
  return useMemo(() => ({
    ref,
    present: () => ref.current?.present(),
    dismiss: () => ref.current?.dismiss(),
  }), []);
}

interface SheetProps {
  sheetRef: SheetRef;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
}

function Backdrop(props: BottomSheetBackdropProps) {
  return <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.32} pressBehavior="close" />;
}

/** The sheet's pane: the system's liquid glass where there is one. */
function GlassBackground({ style }: BottomSheetBackgroundProps) {
  const theme = useTheme();
  return (
    <GlassView
      glassEffectStyle="regular"
      colorScheme={theme.isDark ? 'dark' : 'light'}
      // The library hands its solid fill in with the style; the glass has to show through.
      style={[style, { backgroundColor: 'transparent', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, overflow: 'hidden' }]}
    />
  );
}

/**
 * The app's modal bottom sheet: rounded at the top, sized to its content,
 * scrolling once it would pass most of the screen, lifted by the keyboard.
 */
export function Sheet({ sheetRef, title, children, onDismiss }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // A short eased slide: the default spring feels slow to settle, most of all on the web.
  const animationConfigs = useBottomSheetTimingConfigs({ duration: 260 });

  // Android's back button closes an open sheet before it pops the screen.
  useEffect(() => {
    if (!open || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      sheetRef.current?.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [open, sheetRef]);

  return (
    <BottomSheetModal
      ref={sheetRef}
      onChange={(index) => setOpen(index >= 0)}
      onDismiss={() => {
        setOpen(false);
        onDismiss?.();
      }}
      animationConfigs={animationConfigs}
      enableDynamicSizing
      maxDynamicContentSize={height * 0.9}
      enablePanDownToClose
      // A picker opened from a form stacks on top of it and hands back when it closes.
      stackBehavior="push"
      backdropComponent={Backdrop}
      backgroundComponent={LIQUID_GLASS ? GlassBackground : undefined}
      backgroundStyle={{ backgroundColor: theme.surfaceStrong, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }}
      handleIndicatorStyle={{ backgroundColor: theme.faint(0.18), width: 36 }}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize">
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: layout.pageInset, paddingTop: 4, paddingBottom: insets.bottom + 20, gap: 14 }}>
        {title ? (
          <Txt variant="title" style={{ marginBottom: 2 }}>
            {title}
          </Txt>
        ) : null}
        {children}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
