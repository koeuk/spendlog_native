import { useLocalSearchParams } from 'expo-router';

import { FormScreen, useLeaveForm } from '@/components/FormScreen';
import { NoteForm } from '@/forms/NoteForm';
import { useNote } from '@/hooks/notes';
import { useT } from '@/i18n';

/** `/note-form` adds a note; `/note-form?uuid=…` edits one. */
export default function NoteFormScreen() {
  const t = useT();
  const leave = useLeaveForm();
  const { uuid = '' } = useLocalSearchParams<{ uuid?: string }>();
  const query = useNote(uuid);
  const title = uuid ? t('Edit note') : t('New note');

  if (uuid && query.isPending) return <FormScreen title={title} loading />;
  if (uuid && query.error) return <FormScreen title={title} error={query.error} onRetry={() => void query.refetch()} />;

  return <NoteForm key={uuid || 'new'} title={title} note={query.data ?? null} onDone={leave} />;
}
