import { FileText } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { Fab } from '@/components/Fab';
import { Header } from '@/components/Header';
import { Input } from '@/components/Input';
import { ListRow } from '@/components/ListRow';
import { PillButton } from '@/components/PillButton';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen } from '@/components/Screen';
import { Sheet, useSheet, type SheetRef } from '@/components/Sheet';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { StylePicker } from '@/components/StylePicker';
import { useDeleteNoteType, useNoteTypes, useSaveNoteType } from '@/hooks/notes';
import { useForm } from '@/hooks/useForm';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import { layout } from '@/theme/tokens';
import type { NoteType } from '@/types/api';
import { confirm } from '@/utils/confirm';

/** The kinds a note can be filed under: the shared starters and your own. */
function NoteTypesScreen() {
  const t = useT();
  const types = useNoteTypes();
  const canCreate = useCan('notes.create');
  const canEdit = useCan('notes.update');
  const canDelete = useCan('notes.delete');
  const remove = useDeleteNoteType();
  const confirmDelete = useConfirmDelete();
  const sheet = useSheet();
  const [editing, setEditing] = useState<NoteType | null>(null);
  const open = (type: NoteType | null) => {
    setEditing(type);
    sheet.present();
  };

  return (
    <>
      <Screen
        scroll
        refreshing={types.isRefetching && !types.isPending}
        onRefresh={() => void types.refetch()}
        bottomInset={canCreate ? layout.fabClearance : 0}
        contentContainerStyle={styles.content}
        header={<Header title={t('Note types')} back />}>
        {types.isPending ? (
          <SkeletonCard lines={5} />
        ) : types.isError ? (
          <Card>
            <ErrorState error={types.error} onRetry={() => void types.refetch()} compact />
          </Card>
        ) : (types.data ?? []).length === 0 ? (
          <EmptyState icon={FileText} title={t('No note types yet')} />
        ) : (
          <Card padded={false} style={styles.card}>
            {(types.data ?? []).map((type, index, all) => {
              // Shared starter types belong to no one and are not editable from here.
              const editable = canEdit && type.custom;
              return (
                <ListRow
                  key={type.uuid}
                  leading={<CategoryBadge color={type.color} icon={type.icon} size={38} />}
                  title={type.name}
                  subtitle={type.custom ? t('Custom') : t('Built-in')}
                  chevron={editable}
                  divider={index < all.length - 1}
                  onPress={editable ? () => open(type) : undefined}
                  onLongPress={canDelete && type.custom ? () => void confirmDelete({ title: 'Delete this note type?', message: 'Notes filed under it keep their text and lose the type.', success: 'Note type deleted.', run: () => remove.mutateAsync(type.uuid) }) : undefined}
                />
              );
            })}
          </Card>
        )}
      </Screen>
      {canCreate ? <Fab onPress={() => open(null)} accessibilityLabel={t('New note type')} /> : null}
      <NoteTypeSheet sheetRef={sheet.ref} type={editing} />
    </>
  );
}

function NoteTypeSheet({ sheetRef, type }: { sheetRef: SheetRef; type: NoteType | null }) {
  const t = useT();
  return (
    <Sheet sheetRef={sheetRef} title={type ? t('Edit note type') : t('New note type')}>
      <NoteTypeForm key={type?.uuid ?? 'new'} type={type} close={() => sheetRef.current?.dismiss()} />
    </Sheet>
  );
}

function NoteTypeForm({ type, close }: { type: NoteType | null; close: () => void }) {
  const t = useT();
  const save = useSaveNoteType();
  const remove = useDeleteNoteType();
  const canDelete = useCan('notes.delete');
  const form = useForm({ name: type?.name ?? '', color: type?.color ?? 'slate', icon: type?.icon ?? 'file-text' });

  const submit = () =>
    form.submit(
      async () => {
        await save.mutateAsync({ uuid: type?.uuid, payload: form.values });
        toast(t(type ? 'Note type updated.' : 'Note type added.'), 'success');
        close();
      },
      () => ({ name: form.values.name.trim() ? undefined : t('Enter a name.') }),
    );

  const destroy = async () => {
    if (!type) return;
    const ok = await confirm({ title: t('Delete this note type?'), message: t('Notes filed under it keep their text and lose the type.'), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(type.uuid);
      toast(t('Note type deleted.'), 'success');
      close();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  return (
    <View style={styles.form}>
      <Input sheet label={t('Name')} value={form.values.name} onChangeText={(text) => form.set('name', text)} error={form.errors.name} autoFocus={!type} maxLength={60} />
      <StylePicker color={form.values.color} icon={form.values.icon} onColor={(c) => form.set('color', c)} onIcon={(i) => form.set('icon', i)} />
      <PillButton label={t('Save')} onPress={submit} loading={form.submitting} block />
      {type && canDelete ? <PillButton label={t('Delete')} onPress={destroy} loading={remove.isPending} variant="danger" block /> : null}
    </View>
  );
}

export default function GatedNoteTypesScreen() {
  return (
    <RequirePermission permission="notes.view" title="Note types">
      <NoteTypesScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  card: { paddingHorizontal: 14 },
  form: { gap: 12 },
});
