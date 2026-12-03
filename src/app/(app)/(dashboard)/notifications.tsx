import { Bell } from 'lucide-react-native';

import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';
import { useT } from '@/i18n';

/** Notifications pushed from the Home bell. Nothing feeds it yet, so it shows its empty state. */
export default function NotificationsScreen() {
  const t = useT();
  return (
    <Screen header={<Header title={t('Notifications')} back />}>
      <EmptyState icon={Bell} title={t('No notifications yet')} subtitle={t("You're all caught up.")} />
    </Screen>
  );
}
