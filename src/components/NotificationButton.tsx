import { useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useNotificationStore } from '@/store/notifications';
import { useTheme } from '@/theme/useTheme';

import { Txt } from './Txt';

/** Shared inbox access, counting only reminders that have already arrived. */
export function NotificationButton({ size = 34 }: { size?: number }) {
  const t = useT();
  const theme = useTheme();
  const router = useRouter();
  const items = useNotificationStore((state) => state.items);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const unread = items.filter((item) => !item.read && (!item.reminder || item.at <= now)).length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Notifications') + (unread ? ` (${unread})` : '')}
      hitSlop={6}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.button, { width: size, height: size, opacity: pressed ? 0.6 : 1 }]}>
      <Bell size={22} color={theme.faint(0.6)} />
      {unread > 0 && (
        <View style={[styles.badge, { backgroundColor: theme.accent }]}>
          <Txt style={styles.count} color={theme.onAccent}>{unread > 99 ? '99+' : unread}</Txt>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 10, lineHeight: 14 },
});
