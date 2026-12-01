import { useQuery } from '@tanstack/react-query';
import { Laptop, ShieldCheck, Smartphone, Tablet } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { svc } from '@/backend';
import { Card } from '@/components/Card';
import { Header } from '@/components/Header';
import { IconDisc } from '@/components/IconDisc';
import { ListRow } from '@/components/ListRow';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useT } from '@/i18n';
import { useLocaleStore } from '@/store/locale';
import { useTheme } from '@/theme/useTheme';
import { dateTime } from '@/utils/dates';

interface SessionRow {
  id: string;
  login_at: string;
  ip_masked: string | null;
  device_info: { browser?: string; os?: string; device_type?: string; device_name?: string } | null;
  location: { city?: string; country?: string } | null;
}

/** Where and when this account signed in, newest first — to spot a sign-in that was not you. */
export default function SecurityScreen() {
  const t = useT();
  const theme = useTheme();
  const locale = useLocaleStore((state) => state.locale);
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => ((await svc.sessions.list({ page: 1, perPage: 50 })).sessions ?? []) as SessionRow[],
  });

  return (
    <Screen
      scroll
      refreshing={sessions.isRefetching && !sessions.isPending}
      onRefresh={() => void sessions.refetch()}
      contentContainerStyle={styles.content}
      header={<Header title={t('Sign-in history')} back />}>
      <Txt variant="label" faint={0.6} style={styles.intro}>
        {t('If you see a sign-in you do not recognise, change your password.')}
      </Txt>
      {sessions.isPending ? (
        <SkeletonCard lines={5} />
      ) : sessions.isError ? (
        <Card>
          <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} compact />
        </Card>
      ) : (sessions.data ?? []).length === 0 ? (
        <EmptyState icon={ShieldCheck} title={t('No sign-ins recorded yet')} />
      ) : (
        <Card padded={false} style={styles.card}>
          {(sessions.data ?? []).map((s, index, all) => {
            const d = s.device_info ?? {};
            const icon = d.device_type === 'desktop' ? Laptop : d.device_type === 'tablet' ? Tablet : Smartphone;
            const place = [s.location?.city, s.location?.country].filter(Boolean).join(', ');
            return (
              <ListRow
                key={s.id}
                leading={<IconDisc icon={icon} color={index === 0 ? theme.accent : theme.faint(0.5)} />}
                title={[d.device_name, d.browser].filter((v) => v && v !== 'Unknown').join(' · ') || t('Unknown device')}
                subtitle={[dateTime(s.login_at, locale), d.os, place, s.ip_masked].filter(Boolean).join(' · ')}
                divider={index < all.length - 1}
              />
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  intro: { marginHorizontal: 4 },
  card: { paddingHorizontal: 14 },
});
