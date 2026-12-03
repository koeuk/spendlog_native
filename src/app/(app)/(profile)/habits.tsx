import { useRouter } from 'expo-router';
import { Flame } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { Fab } from '@/components/Fab';
import { HabitCheck } from '@/components/HabitCheck';
import { Header } from '@/components/Header';
import { ListRow } from '@/components/ListRow';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useDeleteHabit, useHabits } from '@/hooks/habits';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import { layout } from '@/theme/tokens';
import type { Habit } from '@/types/api';
import { confirm } from '@/utils/confirm';

type View_ = 'active' | 'archived';

/** Small daily things to keep doing: tick today, watch the streak grow. */
function HabitsScreen() {
  const t = useT();
  const router = useRouter();
  const canCreate = useCan('habits.create');
  const canUpdate = useCan('habits.update');
  const canDelete = useCan('habits.delete');
  const remove = useDeleteHabit();
  const [view, setView] = useState<View_>('active');
  const habits = useHabits(view === 'archived');
  const shown = (habits.data ?? []).filter((h) => (view === 'archived' ? h.archived : !h.archived));
  const open = (habit: Habit | null) => router.push(habit ? { pathname: '/habit-form', params: { uuid: habit.uuid } } : '/habit-form');
  // Press and hold a row to delete it, after a confirmation.
  const destroy = async (habit: Habit) => {
    const ok = await confirm({ title: t('Delete this habit?'), message: t('Its whole history goes with it. Archive it instead to keep the history.'), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(habit.uuid);
      toast(t('Habit deleted.'), 'success');
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };
  const doneToday = shown.filter((h) => h.done_today).length;

  return (
    <>
      <Screen
        scroll
        refreshing={habits.isRefetching && !habits.isPending}
        onRefresh={() => void habits.refetch()}
        bottomInset={layout.fabClearance}
        contentContainerStyle={styles.content}
        header={<Header title={t('Habits')} back />}>
        <Segmented
          options={[
            { value: 'active', label: t('Active') },
            { value: 'archived', label: t('Archived') },
          ]}
          value={view}
          onChange={setView}
        />
        {habits.isPending ? (
          <SkeletonCard lines={4} />
        ) : habits.isError ? (
          <Card>
            <ErrorState error={habits.error} onRetry={() => void habits.refetch()} compact />
          </Card>
        ) : shown.length === 0 ? (
          <EmptyState
            icon={Flame}
            title={view === 'archived' ? t('No archived habits') : t('No habits yet')}
            subtitle={view === 'active' ? t('Drink water, read ten pages, walk — start with one.') : undefined}
            actionLabel={view === 'active' && canCreate ? t('New habit') : undefined}
            onAction={() => open(null)}
          />
        ) : (
          <>
            {view === 'active' ? (
              <Txt variant="label" faint={0.6} style={styles.summary}>
                {t(':done of :total done today', { done: doneToday, total: shown.length })}
              </Txt>
            ) : null}
            <Card padded={false} style={styles.card}>
              {shown.map((habit, index) => (
                <ListRow
                  key={habit.uuid}
                  leading={<CategoryBadge color={habit.color} icon={habit.icon} size={40} />}
                  title={habit.name}
                  subtitle={[
                    habit.current_streak > 0 ? t(':count day streak', { count: habit.current_streak }) : t('No streak yet'),
                    t('This week :done/:target', { done: habit.week.done, target: habit.week.target }),
                  ].join(' · ')}
                  trailing={view === 'active' ? <HabitCheck habit={habit} disabled={!canUpdate} /> : undefined}
                  divider={index < shown.length - 1}
                  onPress={() => router.push({ pathname: '/habits/[uuid]', params: { uuid: habit.uuid } })}
                  onLongPress={canDelete ? () => void destroy(habit) : undefined}
                />
              ))}
            </Card>
          </>
        )}
        <View style={styles.spacer} />
      </Screen>
      {canCreate ? <Fab onPress={() => open(null)} accessibilityLabel={t('New habit')} /> : null}
    </>
  );
}

export default function GatedHabitsScreen() {
  return (
    <RequirePermission permission="habits.view" title="Habits">
      <HabitsScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  card: { paddingHorizontal: 14 },
  summary: { marginLeft: 4 },
  spacer: { height: 8 },
});
