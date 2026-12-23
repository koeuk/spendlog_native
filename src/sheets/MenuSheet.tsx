import { LogOut, Search, Bot, ChartNoAxesColumn, CircleHelp, Flame, HandHeart, Handshake, Landmark, NotebookPen, History, Languages, Moon, PiggyBank, Repeat, Settings, Sun, Tag, Tags, Users, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { Input } from '@/components/Input';
import { PillButton } from '@/components/PillButton';
import { Segmented } from '@/components/Segmented';
import { Sheet, type SheetRef } from '@/components/Sheet';
import { Txt } from '@/components/Txt';
import { useOpenFromMenu, type MenuBranch } from '@/hooks/useOpenFromMenu';
import { useT } from '@/i18n';
import { LOCALES, useLocaleStore } from '@/store/locale';
import { userCan, type Permission } from '@/store/permissions';
import { useSessionStore } from '@/store/session';
import { useThemeStore } from '@/store/theme';
import { confirm } from '@/utils/confirm';
import { useTheme } from '@/theme/useTheme';

interface Entry {
  icon: LucideIcon;
  label: string;
  branch: MenuBranch;
  screen: string;
  group: 'Money' | 'Organize' | 'Account' | 'Administration';
  admin?: boolean;
  permission?: Permission;
}

const GROUPS = ['Money', 'Organize', 'Account', 'Administration'] as const;

const ENTRIES: Entry[] = [
  { group: 'Money', icon: PiggyBank, label: 'Savings', branch: '(profile)', screen: 'savings', permission: 'savings.view' },
  { group: 'Money', icon: Handshake, label: 'Borrowing', branch: '(profile)', screen: 'borrowings/index', permission: 'borrowings.view' },
  { group: 'Money', icon: HandHeart, label: 'Lending', branch: '(profile)', screen: 'lendings/index', permission: 'borrowings.view' },
  { group: 'Money', icon: Repeat, label: 'Recurring', branch: '(profile)', screen: 'recurring', permission: 'expenses.view' },
  { group: 'Money', icon: ChartNoAxesColumn, label: 'Reports', branch: '(profile)', screen: 'reports', permission: 'reports.view' },
  { group: 'Money', icon: Bot, label: 'Ask AI', branch: '(profile)', screen: 'chat', permission: 'chat.use' },
  { group: 'Organize', icon: Flame, label: 'Habits', branch: '(profile)', screen: 'habits', permission: 'habits.view' },
  { group: 'Organize', icon: NotebookPen, label: 'Notes', branch: '(profile)', screen: 'notes', permission: 'notes.view' },
  { group: 'Organize', icon: Tags, label: 'Categories', branch: '(profile)', screen: 'categories', permission: 'categories.view' },
  { group: 'Organize', icon: Tag, label: 'Sources', branch: '(profile)', screen: 'income-sources', permission: 'incomes.view' },
  { group: 'Organize', icon: Landmark, label: 'Lender types', branch: '(profile)', screen: 'lender-types', permission: 'borrowings.view' },
  { group: 'Account', icon: History, label: 'Activity log', branch: '(profile)', screen: 'activity/index' },
  { group: 'Account', icon: Settings, label: 'Settings', branch: '(profile)', screen: 'settings' },
  { group: 'Account', icon: CircleHelp, label: 'Help & About', branch: '(profile)', screen: 'help' },
  { group: 'Administration', icon: Users, label: 'Users', branch: '(profile)', screen: 'admin-users', admin: true, permission: 'settings.manage' },
];

/**
 * The Menu tab's sheet: everything that is not one of the four main tabs, as
 * one scannable list. Admin rows only appear for admins; the server gates
 * them too, so hiding them is a courtesy, not the security.
 */
export function MenuSheet({ sheetRef, onDismiss }: { sheetRef: SheetRef; onDismiss?: () => void }) {
  const t = useT();
  const theme = useTheme();
  const open = useOpenFromMenu();
  const user = useSessionStore((state) => state.user);
  const setMode = useThemeStore((state) => state.setMode);
  const signOut = useSessionStore((state) => state.signOut);
  const leave = async () => {
    const ok = await confirm({ title: t('Sign out?'), message: t('Only this device is signed out.'), confirmLabel: t('Sign out') });
    if (!ok) return;
    sheetRef.current?.dismiss();
    await signOut();
  };
  const locale = useLocaleStore((state) => state.locale);
  const setLocale = useLocaleStore((state) => state.setLocale);
  const [query, setQuery] = useState('');
  // Four tiles to a row, sized from the measured width so the gaps never push one onto the next line.
  const [gridWidth, setGridWidth] = useState(0);
  const tileWidth = gridWidth ? Math.floor((gridWidth - GAP * 3) / 4) : undefined;
  const needle = query.trim().toLowerCase();
  const rows = ENTRIES.filter((entry) => (entry.permission ? userCan(user, entry.permission) : !entry.admin || !!user?.is_admin)).filter(
    (entry) => !needle || t(entry.label).toLowerCase().includes(needle) || entry.label.toLowerCase().includes(needle),
  );

  return (
    <Sheet sheetRef={sheetRef} title={t('Menu')} onDismiss={onDismiss}>
      <View>
        <Input
          sheet
          placeholder={t('Search')}
          value={query}
          onChangeText={setQuery}
          left={<Search size={18} color={theme.faint(0.45)} />}
          accessibilityLabel={t('Search')}
          containerStyle={styles.search}
        />
        {rows.length === 0 ? (
          <Txt faint={0.5} style={styles.empty}>
            {t('Nothing matches.')}
          </Txt>
        ) : null}
        {/* One grid, no section headings: still in group order. */}
        <View style={[styles.grid, styles.group]} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
          {GROUPS.flatMap((group) => rows.filter((entry) => entry.group === group)).map((entry) => {
            const Icon = entry.icon;
            return (
              <Pressable
                key={entry.screen}
                accessibilityRole="button"
                accessibilityLabel={t(entry.label)}
                onPress={() => {
                  // Close first, then go: the sheet lives above the navigator,
                  // so leaving it open would strand it over the new screen.
                  sheetRef.current?.dismiss();
                  setQuery('');
                  open(entry.branch, entry.screen);
                }}
                style={({ pressed }) => [
                  styles.tile,
                  tileWidth ? { width: tileWidth } : null,
                  { opacity: pressed ? 0.6 : 1 },
                ]}>
                <View style={[styles.tileIcon, { backgroundColor: theme.accentSoft }]}>
                  <Icon size={22} color={theme.accent} />
                </View>
                <Txt variant="label" weight="medium" numberOfLines={2} style={styles.tileLabel}>
                  {t(entry.label)}
                </Txt>
              </Pressable>
            );
          })}
        </View>
        <Txt variant="caption" weight="semibold" faint={0.5} style={styles.groupTitle}>{t('Preferences')}</Txt>
        <View style={[styles.themeRow, styles.divided, { borderBottomColor: theme.hairline }]}>
          <Languages size={22} color={theme.faint(0.75)} />
          <Txt weight="medium" style={styles.themeLabel}>
            {t('Language')}
          </Txt>
          <View style={styles.languages}>
            <Segmented options={LOCALES.map((option) => ({ value: option.code, label: option.label }))} value={locale} onChange={setLocale} />
          </View>
        </View>
        <View style={styles.themeRow}>
          {theme.isDark ? <Moon size={22} color={theme.faint(0.75)} /> : <Sun size={22} color={theme.faint(0.75)} />}
          <Txt weight="medium" style={styles.themeLabel}>
            {t('Dark mode')}
          </Txt>
          <Switch value={theme.isDark} onValueChange={(on) => setMode(on ? 'dark' : 'light')} trackColor={{ true: theme.accent }} thumbColor="#FFFFFF" />
        </View>
        <PillButton label={t('Sign out')} icon={LogOut} variant="danger" onPress={() => void leave()} block style={styles.signOut} />
      </View>
    </Sheet>
  );
}

const GAP = 10;

const styles = StyleSheet.create({
  group: { marginBottom: 16 },
  search: { marginBottom: 12 },
  signOut: { marginTop: 16 },
  empty: { textAlign: 'center', paddingVertical: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { width: '22%', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10 },
  tileIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { textAlign: 'center' },
  groupTitle: { paddingTop: 4, paddingBottom: 6 },
  themeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 56 },
  themeLabel: { flex: 1 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth },
  languages: { width: 176 },
});
