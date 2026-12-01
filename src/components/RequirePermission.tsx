import { Redirect, type Href } from 'expo-router';
import { Lock } from 'lucide-react-native';
import type { ReactNode } from 'react';

import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';
import { useT } from '@/i18n';
import { homeHref, userCan, type Permission } from '@/store/permissions';
import { useSessionStore } from '@/store/session';

interface RequirePermissionProps {
  permission: Permission;
  title: string;
  /** Send the account to its first openable tab instead of showing a lock (the dashboard). */
  redirect?: boolean;
  children: ReactNode;
}

/**
 * A screen whose view permission the account lacks: a lock, not a 403 toast
 * (AUDIT #6), or for the dashboard a redirect to the first tab it may open (AUDIT #7).
 */
export function RequirePermission({ permission, title, redirect = false, children }: RequirePermissionProps) {
  const t = useT();
  const user = useSessionStore((state) => state.user);
  if (userCan(user, permission)) return <>{children}</>;
  if (redirect) {
    const href = homeHref(user);
    if (href !== '/') return <Redirect href={href as Href} />;
  }
  return (
    <Screen header={<Header large title={t(title)} />}>
      <EmptyState icon={Lock} title={t('You do not have access to this page.')} subtitle={t('Ask an administrator if you need it.')} />
    </Screen>
  );
}
