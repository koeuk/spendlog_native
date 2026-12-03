import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pencil } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { Header } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen } from '@/components/Screen';
import { ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useNote } from '@/hooks/notes';
import { useT } from '@/i18n';
import { useLocaleStore } from '@/store/locale';
import { useCan } from '@/store/permissions';
import { longDate } from '@/utils/dates';

/** One note, read in full. */
function NoteDetailScreen() {
  const t = useT();
  const router = useRouter();
  const locale = useLocaleStore((state) => state.locale);
  const canEdit = useCan('notes.update');
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const query = useNote(uuid);
  const note = query.data;

  return (
    <Screen
      scroll
      header={
        <Header
          title={t('Note')}
          back
          right={note && canEdit ? <IconButton icon={Pencil} onPress={() => router.push({ pathname: '/note-form', params: { uuid } })} accessibilityLabel={t('Edit')} /> : undefined}
        />
      }>
      {query.isPending ? (
        <SkeletonCard lines={5} />
      ) : query.isError || !note ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
      ) : (
        <Card style={styles.card}>
          <View style={styles.top}>
            <CategoryBadge color={note.type?.color ?? 'slate'} icon={note.type?.icon ?? 'file-text'} size={44} />
            <View style={styles.titles}>
              <Txt variant="heading">{note.title}</Txt>
              <Txt variant="label" faint={0.55}>
                {[longDate(note.occurred_at, locale), note.occurred_time, note.type?.name].filter(Boolean).join(' · ')}
              </Txt>
            </View>
          </View>
          {note.content ? <Txt selectable>{note.content}</Txt> : null}
        </Card>
      )}
    </Screen>
  );
}

export default function GatedNoteDetailScreen() {
  return (
    <RequirePermission permission="notes.view" title="Note">
      <NoteDetailScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titles: { flex: 1, gap: 2 },
});
