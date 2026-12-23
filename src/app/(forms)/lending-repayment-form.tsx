import { useLocalSearchParams } from 'expo-router';

import { FormScreen, useLeaveForm } from '@/components/FormScreen';
import { LendingRepaymentForm } from '@/forms/LendingRepaymentForm';
import { useLending } from '@/hooks/lendings';
import { useT } from '@/i18n';

/** `/lending-repayment-form?uuid=<lending>`: they paid some of it back. */
export default function LendingRepaymentFormScreen() {
  const t = useT();
  const leave = useLeaveForm();
  const { uuid = '' } = useLocalSearchParams<{ uuid?: string }>();
  const query = useLending(uuid);
  const title = t('They paid me back');

  if (!uuid) return <FormScreen title={title} missing />;
  if (query.isPending) return <FormScreen title={title} loading />;
  if (query.error || !query.data) return <FormScreen title={title} error={query.error} missing={!query.error} onRetry={() => void query.refetch()} />;

  return <LendingRepaymentForm key={`${query.data.uuid}-${query.data.repaid}`} title={title} lending={query.data} onDone={leave} />;
}
