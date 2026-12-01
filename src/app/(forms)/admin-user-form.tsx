import { useLocalSearchParams } from 'expo-router';

import { FormScreen, useLeaveForm } from '@/components/FormScreen';
import { AdminUserForm } from '@/forms/AdminUserForm';
import { useAdminUser } from '@/hooks/admin';
import { useT } from '@/i18n';

/** `/admin-user-form?uuid=…` edits an account. Accounts are created by signing up. */
export default function AdminUserFormScreen() {
  const t = useT();
  const leave = useLeaveForm();
  const { uuid = '' } = useLocalSearchParams<{ uuid?: string }>();
  const query = useAdminUser(uuid);
  const title = t('Edit user');

  // The form reads the account once, when it mounts, so it waits here for the
  // account to arrive rather than starting empty and filling in underneath.
  if (query.isPending) return <FormScreen title={title} loading />;
  if (query.error) return <FormScreen title={title} error={query.error} onRetry={() => void query.refetch()} />;
  if (!uuid || !query.user) return <FormScreen title={title} missing />;

  return <AdminUserForm key={uuid} title={title} user={query.user} onDone={leave} />;
}
