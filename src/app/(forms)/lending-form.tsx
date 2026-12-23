import { useLocalSearchParams } from 'expo-router';

import { FormScreen, useLeaveForm } from '@/components/FormScreen';
import { LendingForm } from '@/forms/LendingForm';
import { useLending } from '@/hooks/lendings';
import { useT } from '@/i18n';

/** `/lending-form` records money I lent; `/lending-form?uuid=…` edits one. */
export default function LendingFormScreen() {
  const t = useT();
  const leave = useLeaveForm();
  const { uuid = '' } = useLocalSearchParams<{ uuid?: string }>();
  const query = useLending(uuid);
  const title = uuid ? t('Edit lending') : t('Add lending');

  if (uuid && query.isPending) return <FormScreen title={title} loading />;
  if (uuid && query.error) return <FormScreen title={title} error={query.error} onRetry={() => void query.refetch()} />;

  return <LendingForm key={uuid || 'new'} title={title} lending={query.data ?? null} onDone={leave} />;
}
