import { useLocalSearchParams } from 'expo-router';

import { FormScreen, useLeaveForm } from '@/components/FormScreen';
import { HabitForm } from '@/forms/HabitForm';
import { useHabit } from '@/hooks/habits';
import { useT } from '@/i18n';

/** `/habit-form` adds a habit; `/habit-form?uuid=…` shows its progress and edits it. */
export default function HabitFormScreen() {
  const t = useT();
  const leave = useLeaveForm();
  const { uuid = '' } = useLocalSearchParams<{ uuid?: string }>();
  const query = useHabit(uuid);
  const title = uuid ? t('Habit') : t('New habit');

  if (uuid && query.isPending) return <FormScreen title={title} loading />;
  if (uuid && query.error) return <FormScreen title={title} error={query.error} onRetry={() => void query.refetch()} />;

  return <HabitForm key={uuid || 'new'} title={title} habit={query.data ?? null} onDone={leave} />;
}
