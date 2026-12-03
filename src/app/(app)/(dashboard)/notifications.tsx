import { Bell, CheckCheck, Flame, Landmark, Receipt, Wallet } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Linking, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { Card } from '@/components/Card';
import { Header } from '@/components/Header';
import { Input } from '@/components/Input';
import { PillButton } from '@/components/PillButton';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useT } from '@/i18n';
import { requestNotificationPermission } from '@/services/deviceNotifications';
import { useNotificationStore, type NotificationKind } from '@/store/notifications';
import { useLocaleStore } from '@/store/locale';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';
import { confirm } from '@/utils/confirm';
import { dateTime } from '@/utils/dates';

const kinds: { key: NotificationKind; label: string; icon: typeof Bell }[] = [
  { key: 'budget', label: 'Budget warnings', icon: Wallet },
  { key: 'borrowing', label: 'Repayment reminders', icon: Landmark },
  { key: 'habit', label: 'Habit reminders and check-ins', icon: Flame },
  { key: 'expense', label: 'Expense alerts', icon: Receipt },
];

export default function NotificationsScreen() {
  const t = useT();
  const theme = useTheme();
  const locale = useLocaleStore((s) => s.locale);
  const { items, preferences, configure, markRead, clear, ready } = useNotificationStore();
  const [settings, showSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const visible = items.filter((item) => (!item.reminder || item.at <= now)).sort((a, b) => b.at - a.at);
  const unread = visible.filter((item) => !item.read).length;
  const togglePhone = async (enabled: boolean) => {
    if (!enabled) { configure({ phone: false }); return; }
    const owner = useNotificationStore.getState().owner;
    setBusy(true);
    try {
      const granted = await requestNotificationPermission();
      if (useNotificationStore.getState().owner !== owner) return;
      configure({ phone: granted });
      setDenied(!granted);
      if (!granted) toast(t('Allow notifications in your phone settings to receive alerts.'), 'error');
    } catch {
      toast(t('Could not enable phone notifications. Try again.'), 'error');
    } finally { setBusy(false); }
  };
  const clearInbox = async () => {
    if (await confirm({ title: t('Clear notifications?'), message: t('This clears your notification history on this device.'), destructive: true, confirmLabel: t('Clear') })) clear();
  };
  return (
    <Screen header={<Header title={t('Notifications')} back globalActions={false} right={<PillButton label={t('Settings')} size="sm" variant="ghost" onPress={() => showSettings(!settings)} />} />}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={settings || unread > 0 ? (
          <View style={styles.header}>
            {settings && <Card style={styles.settings}>
              <Txt variant="heading">{t('On this device')}</Txt>
              <Txt variant="label" faint={0.6}>{t('Alerts are saved here. Enable phone notifications for banners and scheduled reminders.')}</Txt>
              {Platform.OS !== 'web' && <View style={styles.row}>
                <Txt style={styles.grow}>{t('Phone notifications')}</Txt>
                <Switch accessibilityLabel={t('Phone notifications')} disabled={busy || !ready} value={preferences.phone} onValueChange={(value) => void togglePhone(value)} trackColor={{ true: theme.accent }} />
              </View>}
              {denied && <PillButton label={t('Open phone settings')} variant="tonal" size="sm" onPress={() => void Linking.openSettings()} />}
              {kinds.map(({ key, label }) => <View key={key} style={styles.row}>
                <Txt style={styles.grow}>{t(label)}</Txt>
                <Switch accessibilityLabel={t(label)} disabled={!ready} value={preferences[key]} onValueChange={(value) => configure({ [key]: value })} trackColor={{ true: theme.accent }} />
              </View>)}
              {preferences.expense && <Input label={t('Only expenses of at least (USD)')} value={String(preferences.expenseThreshold || '')} keyboardType="decimal-pad" placeholder="0" onChangeText={(text) => configure({ expenseThreshold: Math.max(0, Number(text.replace(/[^\d.]/g, '')) || 0) })} />}
              <Txt variant="label" faint={0.6}>{t('Habit reminders use each habit’s reminder time. Repayment reminders arrive at 9 AM. Open the app weekly to refresh the next 7 days of reminders (up to 50).')}</Txt>
            </Card>}
            {!!unread && <PillButton label={t('Read all')} icon={CheckCheck} variant="ghost" size="sm" onPress={() => markRead()} />}
          </View>
        ) : undefined}
        ListEmptyComponent={<EmptyState icon={Bell} title={t('No notifications yet')} subtitle={t('Budget alerts, repayments, and habit updates will appear here.')} />}
        renderItem={({ item }) => {
          const Icon = kinds.find((kind) => kind.key === item.kind)?.icon ?? Bell;
          return <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body}. ${t(item.read ? 'Read' : 'Unread')}`} onPress={() => markRead(item.id)}>
            <Card row style={[styles.notification, !item.read && { borderColor: theme.accent, borderWidth: 1 }]}>
              <View style={[styles.icon, { backgroundColor: theme.accentSoft }]}><Icon size={20} color={theme.accent} /></View>
              <View style={styles.grow}>
                <Txt weight={item.read ? 'medium' : 'semibold'}>{item.title}</Txt>
                <Txt variant="label" faint={0.7}>{item.body}</Txt>
                <Txt variant="label" faint={0.45} style={styles.date}>{dateTime(new Date(item.at).toISOString(), locale)}</Txt>
              </View>
              {!item.read && <View style={[styles.dot, { backgroundColor: theme.accent }]} />}
            </Card>
          </Pressable>;
        }}
        ListFooterComponent={visible.length ? <PillButton label={t('Clear notifications')} variant="ghost" onPress={() => void clearInbox()} /> : undefined}
      />
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { gap: 10, paddingTop: 8, paddingBottom: 110 },
  header: { gap: 24, paddingBottom: 12 },
  settings: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, gap: 4 },
  notification: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderColor: 'transparent' },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 8 },
  date: { marginTop: 6 },
});
