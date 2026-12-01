import { Pressable, StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Card } from '@/components/Card';
import { FormActions } from '@/components/FormActions';
import { FormScreen } from '@/components/FormScreen';
import { HabitHeatmap } from '@/components/HabitHeatmap';
import { Input } from '@/components/Input';
import { PillButton } from '@/components/PillButton';
import { Segmented } from '@/components/Segmented';
import { StylePicker } from '@/components/StylePicker';
import { TimeField } from '@/components/TimeField';
import { Txt } from '@/components/Txt';
import { useDeleteHabit, useSaveHabit } from '@/hooks/habits';
import { useForm } from '@/hooks/useForm';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';
import type { Habit, HabitFrequency } from '@/types/api';
import { categoryColor } from '@/utils/categoryStyle';
import { confirm } from '@/utils/confirm';

const DAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
];

/** A habit: what, how often, done-or-not or counted, and an optional reminder. Editing shows how it is going. */
export function HabitForm({ title, habit, onDone }: { title: string; habit: Habit | null; onDone: () => void }) {
  const t = useT();
  const theme = useTheme();
  const save = useSaveHabit();
  const remove = useDeleteHabit();
  const canDelete = useCan('habits.delete');
  const form = useForm({
    name: habit?.name ?? '',
    description: habit?.description ?? '',
    color: habit?.color ?? 'green',
    icon: habit?.icon ?? 'dumbbell',
    frequency: (habit?.frequency ?? 'daily') as HabitFrequency,
    target_days: habit?.target_days ?? [1, 2, 3, 4, 5],
    target_type: (habit?.target_type ?? 'boolean') as 'boolean' | 'measurable',
    target_value: String(habit?.target_value ?? 1),
    unit: habit?.unit ?? '',
    reminder_time: habit?.reminder_time ?? null,
  });

  const payload = (archived?: boolean) => ({ ...form.values, target_value: Number(form.values.target_value), archived });

  const submit = () =>
    form.submit(
      async () => {
        await save.mutateAsync({ uuid: habit?.uuid, payload: payload() });
        toast(t(habit ? 'Habit updated.' : 'Habit added.'), 'success');
        onDone();
      },
      () => ({
        name: form.values.name.trim() ? undefined : t('Name the habit.'),
        target_days: form.values.frequency === 'custom_days' && form.values.target_days.length === 0 ? t('Pick at least one day.') : undefined,
        target_value: form.values.target_type === 'measurable' && !(Number(form.values.target_value) > 0) ? t('Enter a target above zero.') : undefined,
      }),
    );

  const archive = async () => {
    if (!habit) return;
    try {
      await save.mutateAsync({ uuid: habit.uuid, payload: payload(!habit.archived) });
      toast(t(habit.archived ? 'Habit restored.' : 'Habit archived.'), 'success');
      onDone();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const destroy = async () => {
    if (!habit) return;
    const ok = await confirm({ title: t('Delete this habit?'), message: t('Its whole history goes with it. Archive it instead to keep the history.'), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(habit.uuid);
      toast(t('Habit deleted.'), 'success');
      onDone();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const toggleDay = (day: number) => {
    const days = form.values.target_days;
    form.set('target_days', days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort());
  };

  return (
    <FormScreen
      title={title}
      footer={
        <FormActions
          saveLabel={t('Save')}
          onSave={submit}
          saving={form.submitting}
          deleteLabel={habit && canDelete ? t('Delete') : undefined}
          onDelete={habit && canDelete ? destroy : undefined}
          deleting={remove.isPending}
        />
      }>
      <View style={styles.form}>
        {habit ? (
          <Card style={styles.stats}>
            <View style={styles.statRow}>
              <Stat label={t('Current streak')} value={t(':count days', { count: habit.current_streak })} />
              <Stat label={t('Best streak')} value={t(':count days', { count: habit.best_streak })} />
              <Stat label={t('Last 30 days')} value={`${habit.completion_rate}%`} />
            </View>
            <HabitHeatmap completed={habit.completed_dates} color={habit.color} weeks={16} cell={13} />
            <PillButton label={habit.archived ? t('Restore habit') : t('Archive habit')} variant="ghost" size="sm" onPress={archive} />
          </Card>
        ) : null}
        <Input label={t('Name')} value={form.values.name} onChangeText={(text) => form.set('name', text)} error={form.errors.name} autoFocus={!habit} maxLength={100} />
        <Input label={t('Description')} value={form.values.description} onChangeText={(text) => form.set('description', text)} placeholder={t('Optional')} maxLength={500} />
        <Txt variant="label" faint={0.7} style={styles.label}>
          {t('How often')}
        </Txt>
        <Segmented
          options={[
            { value: 'daily', label: t('Every day') },
            { value: 'weekly', label: t('Once a week') },
            { value: 'custom_days', label: t('Some days') },
          ]}
          value={form.values.frequency}
          onChange={(value) => form.set('frequency', value)}
        />
        {form.values.frequency === 'custom_days' ? (
          <>
            <View style={styles.days}>
              {DAYS.map((day) => {
                const on = form.values.target_days.includes(day.value);
                const tint = categoryColor(form.values.color);
                return (
                  <Pressable
                    key={day.value}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={t(day.label)}
                    onPress={() => toggleDay(day.value)}
                    style={[styles.day, { borderColor: on ? tint : theme.hairline, backgroundColor: on ? tint : 'transparent' }]}>
                    <Txt variant="label" weight="semibold" color={on ? '#FFFFFF' : theme.faint(0.7)}>
                      {t(day.label)}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
            {form.errors.target_days ? (
              <Txt variant="label" color={theme.errorInk} style={styles.label}>
                {form.errors.target_days}
              </Txt>
            ) : null}
          </>
        ) : null}
        <Txt variant="label" faint={0.7} style={styles.label}>
          {t('Goal')}
        </Txt>
        <Segmented
          options={[
            { value: 'boolean', label: t('Done or not') },
            { value: 'measurable', label: t('Count it') },
          ]}
          value={form.values.target_type}
          onChange={(value) => form.set('target_type', value)}
        />
        {form.values.target_type === 'measurable' ? (
          <View style={styles.measure}>
            <View style={styles.grow}>
              <Input label={t('Target')} value={form.values.target_value} onChangeText={(text) => form.set('target_value', text)} keyboardType="decimal-pad" error={form.errors.target_value} />
            </View>
            <View style={styles.grow}>
              <Input label={t('Unit')} value={form.values.unit} onChangeText={(text) => form.set('unit', text)} placeholder={t('glasses, pages…')} maxLength={30} />
            </View>
          </View>
        ) : null}
        <TimeField label={t('Reminder')} value={form.values.reminder_time} onChange={(value) => form.set('reminder_time', value)} placeholder={t('No reminder')} />
        <StylePicker color={form.values.color} icon={form.values.icon} onColor={(c) => form.set('color', c)} onIcon={(i) => form.set('icon', i)} />
      </View>
    </FormScreen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="label" faint={0.55}>
        {label}
      </Txt>
      <Txt weight="semibold">{value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  stats: { gap: 12, marginBottom: 6 },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, gap: 2 },
  label: { marginLeft: 12, marginTop: 6 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: { minWidth: 44, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  measure: { flexDirection: 'row', gap: 12 },
  grow: { flex: 1 },
});
