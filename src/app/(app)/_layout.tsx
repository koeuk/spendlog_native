import { selectionAsync } from 'expo-haptics';
import { Tabs } from 'expo-router/js-tabs';
import { NativeTabs } from 'expo-router/native-tabs';
import { useCallback, type ComponentProps } from 'react';
import { Platform } from 'react-native';

import { useSheet } from '@/components/Sheet';
import { DESTINATIONS, MENU_ROUTE, setMenuOpen, TabBar, TabBarInsetContext, tabColors, useTabBarClearance } from '@/components/TabBar';
import { useMoneySettings } from '@/hooks/useMoneySettings';
import { useTabIcons } from '@/hooks/useTabIcons';
import { useT } from '@/i18n';
import { MenuSheet } from '@/sheets/MenuSheet';
import { useTheme } from '@/theme/useTheme';

export const unstable_settings = {
  anchor: '(dashboard)',
};

type IconProps = ComponentProps<typeof NativeTabs.Trigger.Icon>;

/**
 * The signed-in frame: five branches, each keeping its own stack.
 * - iOS / Android: the system tab bar (`NativeTabs`) — Liquid Glass on iOS 26,
 *   shrinking while you scroll down.
 * - Web: Tabs with no bar of their own, and the floating glass dock instead.
 * Menu is not a page: its tab is disabled and pressing it opens the menu sheet.
 */
export default function AppLayout() {
  const theme = useTheme();
  const t = useT();
  const menu = useSheet();
  // The open flag lives in a tiny store the dock reads, so opening the menu
  // re-renders only the dock, not every tab screen, while the sheet slides up.
  const { present } = menu;
  const openMenu = useCallback(() => {
    present();
    requestAnimationFrame(() => setMenuOpen(true));
  }, [present]);
  const renderTabBar = useCallback(
    (props: Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]) => <TabBar {...props} onMenu={openMenu} />,
    [openMenu],
  );
  const clearance = useTabBarClearance();
  const colors = tabColors(theme.isDark);
  const images = useTabIcons(colors);
  // Fetched as soon as the shell mounts, so the first amount field already
  // starts on the admin's default currency rather than the fallback.
  useMoneySettings();

  if (Platform.OS === 'web') {
    return (
      <TabBarInsetContext.Provider value={clearance}>
        <Tabs
          // Back from a screen the menu opened returns to the tab it was opened from.
          backBehavior="history"
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: theme.ground }, lazy: true }}
          tabBar={renderTabBar}>
          {DESTINATIONS.map((d) => (
            <Tabs.Screen key={d.name} name={d.name} />
          ))}
        </Tabs>
        <MenuSheet sheetRef={menu.ref} onDismiss={() => setMenuOpen(false)} />
      </TabBarInsetContext.Provider>
    );
  }

  return (
    <TabBarInsetContext.Provider value={clearance}>
      <NativeTabs
        tintColor={colors.selected}
        iconColor={{ default: colors.idle, selected: colors.selected }}
        labelStyle={{ default: { color: colors.idle }, selected: { color: colors.selected } }}
        minimizeBehavior="onScrollDown">
        {DESTINATIONS.map((d) => {
          const isMenu = d.name === MENU_ROUTE;
          const drawn = images?.[d.name];
          // Drawn Ionicons keep our colours on iOS 26; SF Symbols until they are ready.
          const icon = (
            drawn
              ? { src: drawn, renderingMode: 'original', md: d.md }
              : { sf: d.sf, md: d.md, selectedColor: colors.selected }
          ) as IconProps;
          return (
            <NativeTabs.Trigger
              key={d.name}
              name={d.name}
              disabled={isMenu}
              listeners={
                isMenu
                  ? {
                      tabPress: () => {
                        void selectionAsync().catch(() => {});
                        menu.present();
                      },
                    }
                  : undefined
              }>
              <NativeTabs.Trigger.Icon {...icon} />
              <NativeTabs.Trigger.Label selectedStyle={{ color: colors.selected }}>{t(d.label)}</NativeTabs.Trigger.Label>
            </NativeTabs.Trigger>
          );
        })}
      </NativeTabs>
      <MenuSheet sheetRef={menu.ref} onDismiss={() => setMenuOpen(false)} />
    </TabBarInsetContext.Provider>
  );
}
