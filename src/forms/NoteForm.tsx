import { StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { CategoryBadge } from '@/components/CategoryBadge';
import { DateField } from '@/components/DateField';
import { FormActions } from '@/components/FormActions';
import { FormScreen } from '@/components/FormScreen';
import { Input } from '@/components/Input';
import { OptionPicker } from '@/components/OptionPicker';
import { TimeField } from '@/components/TimeField';
import { useDeleteNote, useNoteTypes, useSaveNote } from '@/hooks/notes';
import { useForm } from '@/hooks/useForm';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import type { Note } from '@/types/api';
import { confirm } from '@/utils/confirm';
import { todayYmd } from '@/utils/dates';

const NONE = '__none__';

/** A note about something that happened: what, when, and a type to find it by later. */
export function NoteForm({ title, note, onDone }: { title: string; note: Note | null; onDone: () => void }) {
  const t = useT();
  const { data: types = [] } = useNoteTypes();
  const save = useSaveNote();
  const remove = useDeleteNote();
  const canDelete = useCan('notes.delete');
  const form = useForm({
    title: note?.title ?? '',
    content: note?.content ?? '',
    type_uuid: note?.type?.uuid ?? null,
    occurred_at: note?.occurred_at ?? todayYmd(),
    occurred_time: note?.occurred_time ?? null,
  });

  const submit = () =>
    form.submit(
      async () => {
        await save.mutateAsync({ uuid: note?.uuid, payload: { ...form.values } });
        toast(t(note ? 'Note updated.' : 'Note added.'), 'success');
        onDone();
      },
      () => ({
        title: form.values.title.trim() ? undefined : t('Give the note a title.'),
        occurred_at: form.values.occurred_at ? undefined : t('Pick a date.'),
      }),
    );

  const destroy = async () => {
    if (!note) return;
    const ok = await confirm({ title: t('Delete this note?'), message: t('This cannot be undone.'), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(note.uuid);
      toast(t('Note deleted.'), 'success');
      onDone();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  return (
    <FormScreen
      title={title}
      footer={
        <FormActions
          saveLabel={t('Save')}
          onSave={submit}
          saving={form.submitting}
          deleteLabel={note && canDelete ? t('Delete') : undefined}
          onDelete={note && canDelete ? destroy : undefined}
          deleting={remove.isPending}
        />
      }>
      <View style={styles.form}>
        <Input label={t('Title')} value={form.values.title} onChangeText={(text) => form.set('title', text)} error={form.errors.title} autoFocus={!note} maxLength={255} />
        <OptionPicker
          label={t('Type')}
          value={form.values.type_uuid ?? NONE}
          onChange={(value) => form.set('type_uuid', value === NONE ? null : value)}
          options={[
            { value: NONE, label: t('No type') },
            ...types.map((type) => ({ value: type.uuid, label: type.name, leading: <CategoryBadge color={type.color} icon={type.icon} size={34} /> })),
          ]}
        />
        <View style={styles.when}>
          <View style={styles.grow}>
            <DateField label={t('Date')} value={form.values.occurred_at} onChange={(value) => form.set('occurred_at', value ?? '')} error={form.errors.occurred_at} />
          </View>
          <View style={styles.grow}>
            <TimeField label={t('Time')} value={form.values.occurred_time} onChange={(value) => form.set('occurred_time', value)} placeholder={t('Any time')} />
          </View>
        </View>
        <Input
          label={t('Details')}
          value={form.values.content}
          onChangeText={(text) => form.set('content', text)}
          multiline
          placeholder={t('What happened, who was there, what to remember…')}
          containerStyle={styles.content}
        />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 4 },
  when: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
  content: { minHeight: 160 },
});
