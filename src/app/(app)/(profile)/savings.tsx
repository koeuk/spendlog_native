import { useRouter } from 'expo-router';
import { ArrowDownToLine, ArrowUpFromLine, PiggyBank } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { Fab } from '@/components/Fab';
import { Header } from '@/components/Header';
import { IconDisc } from '@/components/IconDisc';
import { ListRow } from '@/components/ListRow';
import { MonthStepper } from '@/components/MonthStepper';
import { PillButton } from '@/components/PillButton';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { useSheet } from '@/components/Sheet';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useDeleteSavingsEntry, useDeleteSavingsGoal, useSavingsEntries, useSavingsGoals, useSavingsPlan, useSavingsSummary } from '@/hooks/savings';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { SavingsGoalSheet } from '@/sheets/SavingsGoalSheet';
import { useCan } from '@/store/permissions';
import { useT } from '@/i18n';
import { useLocaleStore } from '@/store/locale';
import { layout } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { SavingsEntry, SavingsGoal, SavingsStatus } from '@/types/api';
import { currentYm, dayLabel, monthLabel } from '@/utils/dates';
import { amountNumber, formatMoney } from '@/utils/money';

/** A monthly plan and the ledger behind it; the balance carries over between months. */
export default function SavingsScreen() {
  const t = useT();
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  // Most of the screen, leaving a sliver of the next card in view.
  const cardWidth = Math.round((screenWidth - layout.pageInset * 2) * 0.82);
  const router = useRouter();
  const locale = useLocaleStore((state) => state.locale);
  const [month, setMonth] = useState(currentYm());
  const summary = useSavingsSummary(month);
  const entries = useSavingsEntries(month);
  const plan = useSavingsPlan(month);
  const goals = useSavingsGoals();
  const goalSheet = useSheet();
  const [goal, setGoal] = useState<SavingsGoal | null>(null);
  const canCreate = useCan('savings.create');
  const canDelete = useCan('savings.delete');
  const removeGoal = useDeleteSavingsGoal();
  const removeEntry = useDeleteSavingsEntry();
  const confirmDelete = useConfirmDelete();
  const openGoal = (next: SavingsGoal | null) => {
    setGoal(next);
    goalSheet.present();
  };
  const openPlan = () => router.push({ pathname: '/savings-plan-form', params: { month } });
  const openEntry = (entry: SavingsEntry | null) => router.push({ pathname: '/savings-entry-form', params: entry ? { month, uuid: entry.uuid } : { month } });

  const refresh = () => {
    void summary.refetch();
    void entries.refetch();
    void plan.refetch();
    void goals.refetch();
  };

  const statusLine = (status: SavingsStatus, remaining: string) => {
    if (status === 'met') return t('Plan met');
    if (status === 'close') return t(':amount to go', { amount: formatMoney(remaining) });
    return t(':amount to go', { amount: formatMoney(remaining) });
  };

  const data = summary.data;
  const planned = amountNumber(data?.planned);

  // "this month" only while it really is. The stepper can sit on any month,
  // and a label that goes on claiming the present while August is on screen is
  // worse than no label at all.
  const thisMonth = month === currentYm();
  const named = monthLabel(month, locale);

  return (
    <>
      <Screen scroll refreshing={summary.isRefetching && !summary.isPending} onRefresh={refresh} bottomInset={layout.fabClearance} contentContainerStyle={styles.content} header={<Header title={t('Savings')} back />}>
        <MonthStepper month={month} onChange={setMonth} />
        {summary.isPending ? (
          <>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={2} />
          </>
        ) : summary.isError ? (
          <Card>
            <ErrorState error={summary.error} onRetry={refresh} compact />
          </Card>
        ) : data ? (
          // One row the width of the page, so the second card peeks in from
          // the edge and says the row scrolls; each swipe lands on a card.
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={cardWidth + SUMMARY_GAP}
            decelerationRate="fast"
            style={styles.summaryRow}
            contentContainerStyle={styles.summaryContent}>
                <Card style={[styles.section, styles.summaryCard, { width: cardWidth }]}>
                  <View style={styles.rowBetween}>
                    <Txt variant="label" faint={0.6}>
                      {thisMonth ? t('Saved this month') : t('Saved in :month', { month: named })}
                    </Txt>
                    <PillButton label={planned > 0 ? t('Change plan') : t('Set a plan')} variant="tonal" size="sm" onPress={openPlan} />
                  </View>
                  <Txt variant="display">
                    {formatMoney(data.saved_this_month)}
                    {planned > 0 ? (
                      <Txt variant="heading" faint={0.5}>
                        {' '}
                        {t('of')} {formatMoney(data.planned)}
                      </Txt>
                    ) : null}
                  </Txt>
                  {planned > 0 ? (
                    <>
                      <ProgressBar percent={data.percent} color={data.status === 'met' ? theme.accent : data.status === 'close' ? '#F59E0B' : theme.accent} />
                      <Txt variant="label" faint={0.6}>
                        {statusLine(data.status, data.remaining)} · {data.percent_raw}%
                      </Txt>
                    </>
                  ) : (
                    <Txt variant="label" faint={0.55}>
                      {thisMonth ? t('No plan for this month yet.') : t('No plan for :month yet.', { month: named })}
                    </Txt>
                  )}
                </Card>
                <Card style={[styles.section, styles.summaryCard, { width: cardWidth }]}>
                  <Txt variant="label" faint={0.6}>
                    {t('Total saved')}
                  </Txt>
                  <Txt variant="xl">{formatMoney(data.total_saved, 'signed')}</Txt>
                  <Txt variant="label" faint={0.5}>
                    {thisMonth
                      ? data.entries_count === 1
                        ? t('1 entry this month')
                        : t(':count entries this month', { count: data.entries_count })
                      : data.entries_count === 1
                        ? t('1 entry in :month', { month: named })
                        : t(':count entries in :month', { count: data.entries_count, month: named })}
                  </Txt>
                </Card>
          </ScrollView>
        ) : null}

        <Card padded={false} style={styles.card}>
          <View style={[styles.rowBetween, styles.goalsHead]}>
            <Txt variant="heading">{t('Goals')}</Txt>
            {canCreate ? <PillButton label={t('New goal')} variant="tonal" size="sm" onPress={() => openGoal(null)} /> : null}
          </View>
          {goals.isPending ? null : (goals.data ?? []).length === 0 ? (
            <Txt variant="label" faint={0.55} style={styles.goalsEmpty}>
              {t('Set a goal — a trip, a phone, an emergency fund — and track it here.')}
            </Txt>
          ) : (
            (goals.data ?? []).map((g, index, all) => (
              <ListRow
                key={g.uuid}
                leading={<CategoryBadge color={g.color} icon={g.icon} size={38} />}
                title={g.name}
                subtitle={`${formatMoney(g.current_amount)} ${t('of')} ${formatMoney(g.target_amount)}${g.target_date ? ` · ${dayLabel(g.target_date, locale)}` : ''}`}
                trailingText={`${g.percent}%`}
                trailingColor={g.percent >= 100 ? theme.accent : undefined}
                divider={index < all.length - 1}
                onPress={() => openGoal(g)}
                onLongPress={canDelete ? () => void confirmDelete({ title: 'Delete this goal?', success: 'Goal deleted.', run: () => removeGoal.mutateAsync(g.uuid) }) : undefined}
              />
            ))
          )}
        </Card>

        {entries.isPending ? (
          <SkeletonCard lines={3} />
        ) : entries.isError ? (
          <Card>
            <ErrorState error={entries.error} onRetry={refresh} compact />
          </Card>
        ) : entries.data && entries.data.length === 0 ? (
          <EmptyState icon={PiggyBank} title={thisMonth ? t('Nothing saved this month yet.') : t('Nothing saved in :month.', { month: named })} actionLabel={t('Add to savings')} onAction={() => openEntry(null)} compact />
        ) : entries.data ? (
          <Card padded={false} style={styles.card}>
            {entries.data.map((entry, index) => {
              const deposit = entry.type === 'deposit';
              return (
                <ListRow
                  key={entry.uuid}
                  leading={<IconDisc icon={deposit ? ArrowDownToLine : ArrowUpFromLine} color={deposit ? theme.accent : theme.errorInk} />}
                  title={deposit ? (entry.source ?? t('Deposit')) : t('Withdrawal')}
                  subtitle={[dayLabel(entry.saved_on, locale), entry.note].filter(Boolean).join(' · ')}
                  trailingText={`${deposit ? '+' : '−'}${formatMoney(entry.amount)}`}
                  trailingColor={deposit ? theme.accent : theme.errorInk}
                  divider={index < entries.data.length - 1}
                  onPress={() => openEntry(entry)}
                  onLongPress={() => void confirmDelete({ title: 'Delete this entry?', message: 'This cannot be undone.', success: 'Entry deleted.', run: () => removeEntry.mutateAsync(entry.uuid) })}
                />
              );
            })}
          </Card>
        ) : null}
      </Screen>
      {canCreate ? <Fab onPress={() => openEntry(null)} accessibilityLabel={t('Add to savings')} /> : null}
      <SavingsGoalSheet sheetRef={goalSheet.ref} goal={goal} />
    </>
  );
}

const SUMMARY_GAP = 12;

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  section: { gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { paddingHorizontal: 14 },
  goalsHead: { paddingTop: 14, paddingBottom: 6 },
  goalsEmpty: { paddingBottom: 14 },
  // Out to the screen edges, then padded back in: the cards scroll to the
  // edge rather than being clipped at the page inset.
  summaryRow: { marginHorizontal: -layout.pageInset },
  summaryContent: { paddingHorizontal: layout.pageInset, gap: SUMMARY_GAP },
  summaryCard: { justifyContent: 'space-between' },
});
