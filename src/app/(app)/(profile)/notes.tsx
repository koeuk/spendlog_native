import { useRouter } from 'expo-router';
import { Eye, NotebookPen, Search, Settings2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { Chips } from '@/components/Chips';
import { Fab } from '@/components/Fab';
import { Header } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { ListRow } from '@/components/ListRow';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen, ScreenList } from '@/components/Screen';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { useTabBarInset } from '@/components/TabBar';
import { Txt } from '@/components/Txt';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDeleteNote, useNotes, useNoteTypes } from '@/hooks/notes';
import { useOpenFromMenu } from '@/hooks/useOpenFromMenu';
import { useT } from '@/i18n';
import { useLocaleStore } from '@/store/locale';
import { useCan } from '@/store/permissions';
import { layout } from '@/theme/tokens';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';
import type { Note } from '@/types/api';
import { confirm } from '@/utils/confirm';
import { longDate } from '@/utils/dates';
import { groupConsecutive } from '@/utils/group';

/** A diary of things worth remembering: a doctor's visit, a repair, a promise. */
function NotesScreen() {
  const t = useT();
  const theme = useTheme();
  const router = useRouter();
  const openFromMenu = useOpenFromMenu();
  const tabBarInset = useTabBarInset();
  const locale = useLocaleStore((state) => state.locale);
  const canCreate = useCan('notes.create');
  const canEdit = useCan('notes.update');
  const canDelete = useCan('notes.delete');
  const remove = useDeleteNote();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim());
  const [typeUuid, setTypeUuid] = useState<string | null>(null);
  const { data: types = [] } = useNoteTypes();
  const list = useNotes({ search: term || undefined, type: typeUuid ?? undefined });
  const groups = useMemo(() => groupConsecutive(list.items, (note) => note.occurred_at), [list.items]);
  const open = (note: Note | null) => router.push(note ? { pathname: '/note-form', params: { uuid: note.uuid } } : '/note-form');
  const view = (note: Note) => router.push({ pathname: '/notes/[uuid]', params: { uuid: note.uuid } });
  const destroy = async (note: Note) => {
    const ok = await confirm({ title: t('Delete this note?'), message: note.title, confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(note.uuid);
      toast(t('Note deleted.'), 'success');
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };
  const typeName = types.find((type) => type.uuid === typeUuid)?.name ?? null;

  return (
    <>
      <Screen
        padded={false}
        header={<Header title={t('Notes')} back right={<IconButton icon={Settings2} onPress={() => openFromMenu('(profile)', 'note-types')} accessibilityLabel={t('Note types')} />} />}>
        <ScreenList
          data={groups}
          keyExtractor={(group) => group.key}
          contentContainerStyle={[styles.list, { paddingBottom: layout.fabClearance + tabBarInset }]}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isPending && !list.isFetchingNextPage} onRefresh={() => void list.refetch()} tintColor={theme.accent} />}
          ListHeaderComponent={
            <View style={styles.head}>
              <Input placeholder={t('Search notes')} value={search} onChangeText={setSearch} left={<Search size={18} color={theme.faint(0.45)} />} accessibilityLabel={t('Search notes')} />
              <Chips
                options={[t('All'), ...types.map((type) => type.name)]}
                selected={typeName ?? t('All')}
                onSelect={(label) => setTypeUuid(types.find((type) => type.name === label)?.uuid ?? null)}
              />
            </View>
          }
          renderItem={({ item: group }) => (
            <View style={styles.group}>
              <Txt variant="label" faint={0.55} style={styles.day}>
                {longDate(group.key, locale)}
              </Txt>
              <Card padded={false} style={styles.card}>
                {group.items.map((note, index) => (
                  <ListRow
                    key={note.uuid}
                    leading={note.type ? <CategoryBadge color={note.type.color} icon={note.type.icon} size={38} /> : <CategoryBadge color="slate" icon="file-text" size={38} />}
                    title={note.title}
                    subtitle={[note.occurred_time, note.type?.name, note.content.split('\n')[0]].filter(Boolean).join(' · ')}
                    divider={index < group.items.length - 1}
                    trailing={<IconButton icon={Eye} onPress={() => view(note)} accessibilityLabel={t('View details')} />}
                    onPress={canEdit ? () => open(note) : undefined}
                    onLongPress={canDelete ? () => void destroy(note) : undefined}
                  />
                ))}
              </Card>
            </View>
          )}
          ListEmptyComponent={
            list.isPending ? (
              <SkeletonCard lines={4} />
            ) : list.isError ? (
              <ErrorState error={list.error} onRetry={() => void list.refetch()} />
            ) : (
              <EmptyState
                icon={NotebookPen}
                title={term || typeUuid ? t('No matching notes') : t('No notes yet')}
                actionLabel={canCreate && !term && !typeUuid ? t('Write a note') : undefined}
                onAction={() => open(null)}
              />
            )
          }
          ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={theme.accent} style={styles.footer} /> : undefined}
        />
      </Screen>
      {canCreate ? <Fab onPress={() => open(null)} accessibilityLabel={t('Write a note')} /> : null}
    </>
  );
}

export default function GatedNotesScreen() {
  return (
    <RequirePermission permission="notes.view" title="Notes">
      <NotesScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: layout.pageInset, gap: 14 },
  head: { gap: 10, paddingTop: 4 },
  group: { gap: 6 },
  day: { marginLeft: 4 },
  card: { paddingHorizontal: 14 },
  footer: { marginVertical: 16 },
});
