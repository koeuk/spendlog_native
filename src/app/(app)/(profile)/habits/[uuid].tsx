import { useLocalSearchParams, useRouter } from 'expo-router';
import { Archive, ArchiveRestore, Check, Pencil, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { HabitHeatmap } from '@/components/HabitHeatmap';
import { Header } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { PillButton } from '@/components/PillButton';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen } from '@/components/Screen';
import { ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useCheckIn, useDeleteHabit, useHabit, useSaveHabit } from '@/hooks/habits';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import type { Habit } from '@/types/api';
import { categoryColor } from '@/utils/categoryStyle';
import { rgba } from '@/utils/color';
import { confirm } from '@/utils/confirm';
import { dateParam, todayYmd } from '@/utils/dates';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The last seven days, oldest first, ending today. */
function lastWeek() {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - i));
    return { ymd: dateParam(date), weekday: (date.getDay() + 6) % 7, day: date.getDate() };
  });
}

/** One habit: tick today or the last few days, see the streak, edit or delete it. */
function HabitDetailScreen() {
  const t = useT();
  const router = useRouter();
  const { uuid = '' } = useLocalSearchParams<{ uuid: string }>();
  const query = useHabit(uuid);
  const check = useCheckIn();
  const save = useSaveHabit();
  const remove = useDeleteHabit();
  const canUpdate = useCan('habits.update');
  const canDelete = useCan('habits.delete');
  const habit = query.data;

  const setDay = async (target: Habit, day: string, done: boolean) => {
    try {
      await check.mutateAsync({ habit: target, day, done });
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const archive = async () => {
    if (!habit) return;
    try {
      await save.mutateAsync({
        uuid: habit.uuid,
        payload: {
          name: habit.name,
          description: habit.description ?? '',
          color: habit.color,
          icon: habit.icon,
          frequency: habit.frequency,
          target_days: habit.target_days,
          target_type: habit.target_type,
          target_value: habit.target_value,
          unit: habit.unit ?? '',
          reminder_time: habit.reminder_time,
          archived: !habit.archived,
        },
      });
      toast(t(habit.archived ? 'Habit restored.' : 'Habit archived.'), 'success');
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
      router.back();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const actions = habit ? (
    <View style={styles.actions}>
      {canUpdate ? <IconButton icon={Pencil} onPress={() => router.push({ pathname: '/habit-form', params: { uuid } })} accessibilityLabel={t('Edit')} /> : null}
      {canDelete ? <IconButton icon={Trash2} onPress={() => void destroy()} accessibilityLabel={t('Delete')} /> : null}
    </View>
  ) : undefined;

  return (
    <Screen
      scroll
      refreshing={query.isRefetching && !query.isPending}
      onRefresh={() => void query.refetch()}
      contentContainerStyle={styles.content}
      header={<Header title={habit?.name ?? t('Habit')} back globalActions={false} right={actions} />}>
      {query.isPending ? (
        <SkeletonCard lines={5} />
      ) : query.isError ? (
        <Card>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
        </Card>
      ) : habit ? (
        <HabitBody
          habit={habit}
          canUpdate={canUpdate}
          busy={check.isPending}
          onSetDay={(day, done) => void setDay(habit, day, done)}
          onArchive={() => void archive()}
          archiving={save.isPending}
          tint={categoryColor(habit.color)}
        />
      ) : null}
    </Screen>
  );
}

interface BodyProps {
  habit: Habit;
  canUpdate: boolean;
  busy: boolean;
  onSetDay: (day: string, done: boolean) => void;
  onArchive: () => void;
  archiving: boolean;
  tint: string;
}

function HabitBody({ habit, canUpdate, busy, onSetDay, onArchive, archiving, tint }: BodyProps) {
  const t = useT();
  const today = todayYmd();
  const doneOn = (ymd: string) => habit.completed_dates.includes(ymd);
  const editable = canUpdate && !habit.archived;
  const frequency =
    habit.frequency === 'daily'
      ? t('Every day')
      : habit.frequency === 'weekly'
        ? t('Once a week')
        : habit.target_days.map((d) => t(WEEKDAYS[d - 1] ?? '')).join(', ');

  return (
    <>
      <Card style={styles.section}>
        <View style={styles.title}>
          <CategoryBadge color={habit.color} icon={habit.icon} size={48} />
          <View style={styles.grow}>
            <Txt variant="heading" numberOfLines={2}>
              {habit.name}
            </Txt>
            {habit.description ? <Txt faint={0.6}>{habit.description}</Txt> : null}
          </View>
        </View>
        {habit.archived ? (
          <Txt variant="label" faint={0.6}>
            {t('Archived')}
          </Txt>
        ) : (
          <PillButton
            label={habit.done_today ? t('Done today') : t('Mark done today')}
            icon={Check}
            variant={habit.done_today ? 'tonal' : 'filled'}
            loading={busy}
            disabled={!editable}
            onPress={() => onSetDay(today, !habit.done_today)}
            block
          />
        )}
      </Card>

      <Card style={styles.section}>
        <Txt variant="label" faint={0.6}>
          {t('Last 7 days')}
        </Txt>
        <View style={styles.week}>
          {lastWeek().map(({ ymd, weekday, day }) => {
            const done = doneOn(ymd);
            return (
              <Pressable
                key={ymd}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done, disabled: !editable || busy }}
                accessibilityLabel={`${t(WEEKDAYS[weekday] ?? '')} ${day}`}
                disabled={!editable || busy}
                onPress={() => onSetDay(ymd, !done)}
                style={styles.dayCell}>
                <Txt variant="caption" faint={ymd === today ? 1 : 0.55} weight={ymd === today ? 'semibold' : undefined}>
                  {t(WEEKDAYS[weekday] ?? '')}
                </Txt>
                <View style={[styles.dayBox, { borderColor: tint, backgroundColor: done ? tint : rgba(tint, 0.08) }]}>
                  {done ? <Check size={16} color="#FFFFFF" strokeWidth={3} /> : <Txt variant="caption" faint={0.6}>{day}</Txt>}
                </View>
              </Pressable>
            );
          })}
        </View>
        {editable ? (
          <Txt variant="caption" faint={0.5}>
            {t('Tap a day to mark it done or not done.')}
          </Txt>
        ) : null}
      </Card>

      <Card style={styles.section}>
        <View style={styles.stats}>
          <Stat label={t('Current streak')} value={t(':count days', { count: habit.current_streak })} />
          <Stat label={t('Best streak')} value={t(':count days', { count: habit.best_streak })} />
          <Stat label={t('Last 30 days')} value={`${habit.completion_rate}%`} />
        </View>
        <HabitHeatmap completed={habit.completed_dates} color={habit.color} weeks={16} cell={13} />
      </Card>

      <Card style={styles.section}>
        <Fact label={t('How often')} value={frequency} />
        <Fact label={t('This week')} value={`${habit.week.done}/${habit.week.target}`} />
        {habit.target_type === 'measurable' ? <Fact label={t('Target')} value={`${habit.target_value} ${habit.unit ?? ''}`.trim()} /> : null}
        {habit.reminder_time ? <Fact label={t('Reminder')} value={habit.reminder_time.slice(0, 5)} /> : null}
      </Card>

      {canUpdate ? (
        <PillButton
          label={habit.archived ? t('Restore habit') : t('Archive habit')}
          icon={habit.archived ? ArchiveRestore : Archive}
          variant="outline"
          loading={archiving}
          onPress={onArchive}
          block
        />
      ) : null}
      <View style={styles.spacer} />
    </>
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

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Txt variant="label" faint={0.55}>
        {label}
      </Txt>
      <Txt style={styles.factValue}>{value}</Txt>
    </View>
  );
}

export default function GatedHabitDetailScreen() {
  return (
    <RequirePermission permission="habits.view" title="Habits">
      <HabitDetailScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  section: { gap: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, gap: 2 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCell: { alignItems: 'center', gap: 6 },
  dayBox: { width: 36, height: 36, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { gap: 2 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  factValue: { flexShrink: 1, textAlign: 'right' },
  spacer: { height: 8 },
});
