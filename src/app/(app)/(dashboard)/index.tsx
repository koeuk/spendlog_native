import { useRouter } from 'expo-router';
import { Bell, Eye, EyeOff, Moon, Scale, Sun } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AmountEye } from '@/components/AmountEye';
import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { ExpenseRow } from '@/components/ExpenseRow';
import { Fab } from '@/components/Fab';
import { MonthStepper } from '@/components/MonthStepper';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { useSheet } from '@/components/Sheet';
import { SpendingChart } from '@/components/SpendingChart';
import { ErrorState, Skeleton, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useIncomeSummary } from '@/hooks/incomes';
import { useOpenFromMenu } from '@/hooks/useOpenFromMenu';
import { useDashboard, useReport } from '@/hooks/overview';
import { RequirePermission } from '@/components/RequirePermission';
import { useT } from '@/i18n';
import { SummaryControlCard } from '@/components/SummaryControlCard';
import { ManageCardsSheet } from '@/sheets/ManageCardsSheet';
import { useAmountsStore, useCardHidden, useMoney } from '@/store/amounts';
import { useDashboardCardsStore, type SummaryCardId } from '@/store/dashboardCards';
import { useLocaleStore } from '@/store/locale';
import { useSessionStore } from '@/store/session';
import { useThemeStore } from '@/store/theme';
import { layout, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { Dashboard, Expense, Granularity } from '@/types/api';
import { categoryColor } from '@/utils/categoryStyle';
import { currentYm, monthLabel } from '@/utils/dates';
import { rgba } from '@/utils/color';
import { amountNumber, formatMoney, isNegative } from '@/utils/money';

const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All' },
];

/** The salutation for the hour of the day on the device's clock. */
function greeting(hour: number) {
  if (hour < 12) return 'Good morning!';
  if (hour < 18) return 'Good afternoon!';
  return 'Good evening!';
}

/** The payoff screen: how the month is going, in one scroll. */
function DashboardScreen() {
  const t = useT();
  const router = useRouter();
  const openFromMenu = useOpenFromMenu();
  const user = useSessionStore((state) => state.user);
  const [month, setMonth] = useState(currentYm());
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [breakdownPeriod, setBreakdownPeriod] = useState<Granularity>('month');
  const dashboard = useDashboard(month, month, breakdownPeriod);
  const theme = useTheme();
  const setThemeMode = useThemeStore((state) => state.setMode);
  const amountsHidden = useAmountsStore((state) => state.hidden);
  const toggleAmounts = useAmountsStore((state) => state.toggle);
  const at = granularity === 'month' ? month : granularity === 'year' ? month.slice(0, 4) : undefined;
  const report = useReport({ period: granularity, at });
  const openExpense = (expense: Expense | null) => router.push(expense ? { pathname: '/expense-form', params: { uuid: expense.uuid } } : '/expense-form');

  return (
    <>
      <Screen
        scroll
        refreshing={dashboard.isRefetching && !dashboard.isPending}
        onRefresh={() => {
          void dashboard.refetch();
          void report.refetch();
        }}
        bottomInset={layout.fabClearance}
        contentContainerStyle={styles.content}
        header={
          <View style={styles.greeting}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Settings')} onPress={() => openFromMenu('(profile)', 'settings')}>
              <Avatar name={user?.name ?? ''} url={user?.avatar_url} size={44} />
            </Pressable>
            <View style={styles.greetingText}>
              <Txt variant="label" faint={0.55} numberOfLines={1}>
                {t(greeting(new Date().getHours()))}
              </Txt>
              <Txt variant="title" numberOfLines={1}>
                {user?.name ?? ''}
              </Txt>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={theme.isDark ? t('Light mode') : t('Dark mode')}
              hitSlop={10}
              onPress={() => setThemeMode(theme.isDark ? 'light' : 'dark')}
              style={styles.eye}>
              {theme.isDark ? <Sun size={22} color="#888" /> : <Moon size={22} color="#888" />}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Notifications')}
              hitSlop={10}
              onPress={() => router.push('/notifications')}
              style={styles.eye}>
              <Bell size={22} color="#888" />
            </Pressable>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: amountsHidden }}
              accessibilityLabel={amountsHidden ? t('Show amounts') : t('Hide amounts')}
              hitSlop={10}
              onPress={toggleAmounts}
              style={styles.eye}>
              {amountsHidden ? <EyeOff size={22} color="#888" /> : <Eye size={22} color="#888" />}
            </Pressable>
          </View>
        }>
        <MonthStepper month={month} onChange={setMonth} />
        {dashboard.isPending ? (
          <>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={2} />
            <SkeletonCard lines={4} />
          </>
        ) : dashboard.isError ? (
          <Card>
            <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} compact />
          </Card>
        ) : dashboard.data ? (
          <DashboardBody data={dashboard.data} month={month} onOpenExpense={openExpense} breakdownPeriod={breakdownPeriod} onBreakdownPeriod={setBreakdownPeriod} />
        ) : null}

        <Card style={styles.section}>
          <Txt variant="heading">{t('Spending')}</Txt>
          <Segmented options={GRANULARITIES.map((option) => ({ value: option.value, label: t(option.label) }))} value={granularity} onChange={setGranularity} />
          {report.data ? (
            <SpendingChart buckets={report.data.series.buckets} label={report.data.series.label} total={report.data.series.total} />
          ) : report.isError ? (
            <ErrorState error={report.error} onRetry={() => void report.refetch()} compact />
          ) : (
            <Skeleton height={190} rounded={16} />
          )}
        </Card>
        <View style={{ height: 8 }} />
      </Screen>
      <Fab onPress={() => openExpense(null)} accessibilityLabel={t('Add expense')} />
    </>
  );
}

function DashboardBody({
  data,
  month,
  onOpenExpense,
  breakdownPeriod,
  onBreakdownPeriod,
}: {
  data: Dashboard;
  month: string;
  onOpenExpense: (expense: Expense | null) => void;
  breakdownPeriod: Granularity;
  onBreakdownPeriod: (period: Granularity) => void;
}) {
  const t = useT();
  // Masked while the hide-amounts toggle is on.
  const formatMoney = useMoney();
  // The month and net worth cards can also be hidden with their own eye.
  const monthMoney = useMoney('month');
  const worthMoney = useMoney('netWorth');
  const worthHidden = useCardHidden('netWorth');
  const health = data.financial_health;
  const theme = useTheme();
  const router = useRouter();
  const locale = useLocaleStore((state) => state.locale);
  const overall = data.summary.overall;
  const isCurrent = month === data.current_month;
  const negativeBalance = isNegative(data.balance);
  const plannedSavings = amountNumber(data.savings.planned) > 0;
  // The dashboard payload carries the month's income total but not where it
  // came from, so the breakdown the card leans on comes from the income
  // summary. It is the same call the income screen makes, so it is warm.
  const incomeSummary = useIncomeSummary(month);
  const topSource = incomeSummary.data?.by_source[0] ?? null;
  const incomeTotal = amountNumber(data.income.total);

  const manageCardsSheet = useSheet();
  const summaryCards = useDashboardCardsStore((state) => state.cards);
  const visibleCards = summaryCards.filter((card) => card.visible);

  const cardPairs: SummaryCardId[][] = [];
  for (let i = 0; i < visibleCards.length; i += 2) {
    cardPairs.push(visibleCards.slice(i, i + 2).map((c) => c.id));
  }

  // const renderSummaryCard = (id: SummaryCardId) => {
  //   switch (id) {
  //     case 'today':
  //       return (
  //         <Card key="today" style={styles.half}>
  //           <Txt variant="label" faint={0.6}>
  //             {t('Today')}
  //           </Txt>
  //           <Txt variant="xl" numberOfLines={1} adjustsFontSizeToFit>
  //             {formatMoney(data.today.total)}
  //           </Txt>
  //         </Card>
  //       );
  //     case 'balance':
  //       return (
  //         <Card key="balance" style={styles.half}>
  //           <Txt variant="label" faint={0.6}>
  //             {t('Balance')}
  //           </Txt>
  //           <Txt variant="xl" color={negativeBalance ? theme.errorInk : theme.text} numberOfLines={1} adjustsFontSizeToFit>
  //             {formatMoney(data.balance, 'signed')}
  //           </Txt>
  //           <Txt variant="caption" faint={0.5}>
  //             {t('Income')} {formatMoney(data.income.total)}
  //           </Txt>
  //         </Card>
  //       );
  //     case 'savings':
  //       return (
  //         <Pressable key="savings" accessibilityRole="button" style={styles.halfPress} onPress={() => router.push('/savings')}>
  //           <Card style={styles.halfCard}>
  //             <View style={styles.rowBetween}>
  //               <Txt variant="label" faint={0.6}>
  //                 {t('Savings')}
  //               </Txt>
  //               <ChevronRight size={16} color={theme.faint(0.3)} />
  //             </View>
  //             <Txt variant="xl" numberOfLines={1} adjustsFontSizeToFit>
  //               {formatMoney(data.savings.saved_this_month)}
  //             </Txt>
  //             <Txt variant="caption" faint={0.5} numberOfLines={1}>
  //               {t('Total saved')} {formatMoney(data.savings.total_saved, 'signed')}
  //             </Txt>
  //             {plannedSavings ? <ProgressBar percent={data.savings.percent} color={theme.accent} height={6} /> : null}
  //           </Card>
  //         </Pressable>
  //       );
  //     case 'income':
  //       return (
  //         <Pressable key="income" accessibilityRole="button" style={styles.halfPress} onPress={() => router.push('/income')}>
  //           <Card style={styles.halfCard}>
  //             <View style={styles.rowBetween}>
  //               <Txt variant="label" faint={0.6}>
  //                 {t('Incomesd')}
  //               </Txt>
  //               <ChevronRight size={16} color={theme.faint(0.3)} />
  //             </View>
  //             <Txt variant="xl" numberOfLines={1} adjustsFontSizeToFit>
  //               {formatMoney(data.income.total)}
  //             </Txt>
  //             {topSource ? (
  //               <Txt variant="caption" faint={0.5} numberOfLines={1}>
  //                 {t('Top source')} {topSource.source}
  //               </Txt>
  //             ) : null}
  //             {topSource && incomeTotal > 0 ? (
  //               <ProgressBar percent={(amountNumber(topSource.total) / incomeTotal) * 100} color={theme.accent} height={6} />
  //             ) : null}
  //           </Card>
  //         </Pressable>
  //       );
  //   }
  // };

  return (
    <>
      {/* The month's headline sits on the accent, which follows the person's
          own colour or the admin's branding, so it changes with them. */}
      <View style={[styles.section, styles.contrastCard, { backgroundColor: theme.accent }]}>
        <View style={styles.rowBetween}>
          <Txt variant="label" color={rgba(theme.onAccent, 0.75)}>
            {isCurrent ? t('This month') : monthLabel(month, locale)}
          </Txt>
          <AmountEye card="month" color={rgba(theme.onAccent, 0.75)} />
        </View>
        <Txt variant="display" color={theme.onAccent}>
          {monthMoney(overall.spent)}
        </Txt>
        {overall.budget === null ? (
          <View style={styles.budgetRow}>
            <Txt color={rgba(theme.onAccent, 0.75)} style={styles.grow}>
              {t('No budget set')}
            </Txt>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/budgets')}
              style={({ pressed }) => [styles.contrastPill, { backgroundColor: rgba(theme.onAccent, 0.18), opacity: pressed ? 0.7 : 1 }]}>
              <Txt variant="label" weight="semibold" color={theme.onAccent}>
                {t('Set a budget')}
              </Txt>
            </Pressable>
          </View>
        ) : (
          <>
            {/* On the accent a status colour can vanish, so the bar is drawn in
                the text colour and only turns red once the budget is gone. */}
            <ProgressBar
              percent={overall.bar_percent}
              color={overall.status === 'over' ? theme.errorInk : theme.onAccent}
              trackColor={rgba(theme.onAccent, 0.2)}
            />
            <View style={styles.budgetRow}>
              <Txt variant="label" weight={overall.status === 'over' ? 'semibold' : undefined} color={rgba(theme.onAccent, overall.status === 'over' ? 1 : 0.75)} style={styles.grow}>
                {overall.status === 'over'
                  ? t(':amount over budget', { amount: monthMoney(overall.remaining) })
                  : t(':amount left', { amount: monthMoney(overall.remaining) })}
              </Txt>
              <Txt variant="label" color={rgba(theme.onAccent, 0.75)}>
                {t('of')} {monthMoney(overall.budget)}
              </Txt>
            </View>
          </>
        )}
      </View>

      {/* {cardPairs.map((pair, idx) => (
        <View key={idx} style={styles.pair}>
          {pair.map((cardId) => renderSummaryCard(cardId))}
        </View>
      ))} */}

      <SummaryControlCard
        data={data}
        negativeBalance={negativeBalance}
        plannedSavings={plannedSavings}
        topSource={topSource}
        incomeTotal={incomeTotal}
        onOpenManage={manageCardsSheet.present}
      />

      <ManageCardsSheet sheetRef={manageCardsSheet.ref} />

      {health ? (
        <Card style={styles.section}>
          <View style={styles.rowBetween}>
            <View style={styles.sliceName}>
              <Scale size={18} color={theme.faint(0.6)} />
              <Txt variant="heading">{t('Net worth')}</Txt>
              <AmountEye card="netWorth" />
            </View>
            <View style={[styles.badge, { backgroundColor: `${BADGE[health.badge_color]}22` }]}>
              <Txt variant="label" weight="semibold" color={BADGE[health.badge_color]}>
                {t(health.status_label)}
              </Txt>
            </View>
          </View>
          <Txt variant="xl" color={isNegative(health.net_worth) && !worthHidden ? theme.errorInk : theme.text}>
            {worthMoney(health.net_worth, 'signed')}
          </Txt>
          <View style={styles.rowBetween}>
            <Pressable accessibilityRole="link" onPress={() => router.push('/savings')} style={styles.grow}>
              <Txt variant="label" faint={0.55}>
                {t('Savings')}
              </Txt>
              <Txt weight="semibold">{worthMoney(health.total_savings, 'signed')}</Txt>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={() => router.push('/borrowings')} style={styles.grow}>
              <Txt variant="label" faint={0.55}>
                {t('Still owed')}
              </Txt>
              <Txt weight="semibold" color={amountNumber(health.total_debt) > 0 && !worthHidden ? theme.errorInk : theme.text}>
                {worthMoney(health.total_debt)}
              </Txt>
            </Pressable>
          </View>
          {health.overdue_count > 0 ? (
            <Txt variant="label" color={theme.errorInk}>
              {health.overdue_count === 1 ? t('1 repayment is overdue') : t(':count repayments are overdue', { count: health.overdue_count })}
            </Txt>
          ) : null}
        </Card>
      ) : null}

      <Card style={styles.section}>
        <Txt variant="heading">{t('By category')}</Txt>
        <Segmented
          options={GRANULARITIES.map((option) => ({ value: option.value, label: t(option.label) }))}
          value={breakdownPeriod}
          onChange={onBreakdownPeriod}
        />
        {data.breakdown.length === 0 ? (
          <Txt faint={0.5}>{breakdownPeriod === 'month' ? t('Nothing spent this month yet.') : t('Nothing spent in this period.')}</Txt>
        ) : (
          data.breakdown.map((slice) => (
            <View key={slice.uuid} style={styles.slice}>
              <View style={styles.rowBetween}>
                <View style={styles.sliceName}>
                  <View style={[styles.dot, { backgroundColor: categoryColor(slice.color) }]} />
                  <Txt weight="medium" numberOfLines={1} style={styles.grow}>
                    {slice.name}
                  </Txt>
                </View>
                <Txt variant="label" faint={0.6}>
                  {slice.share}%
                </Txt>
                <Txt weight="semibold" style={styles.sliceAmount}>
                  {formatMoney(slice.spent)}
                </Txt>
              </View>
              <ProgressBar percent={slice.share} color={categoryColor(slice.color)} height={6} />
            </View>
          ))
        )}
      </Card>

      <Card style={styles.section}>
        <View style={styles.rowBetween}>
          <Txt variant="heading">{t('Recent expenses')}</Txt>
          <Pressable accessibilityRole="link" onPress={() => router.push('/expenses')}>
            <Txt variant="label" color={theme.accent}>
              {t('See all')}
            </Txt>
          </Pressable>
        </View>
        {data.recent.length === 0 ? (
          <Txt faint={0.5}>{t('No expenses yet, add your first one.')}</Txt>
        ) : (
          <View>
            {data.recent.map((expense, index) => (
              <ExpenseRow key={expense.uuid} expense={expense} showDate divider={index < data.recent.length - 1} onPress={() => onOpenExpense(expense)} />
            ))}
          </View>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: layout.pageInset, paddingTop: 12, paddingBottom: 10 },
  greetingText: { flex: 1 },
  section: { gap: 12 },
  contrastCard: { borderRadius: radius.card, padding: space.lg },
  contrastPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  pair: { flexDirection: 'row', gap: 14 },
  half: { flex: 1, gap: 4 },
  // The pressable carries the width, the card fills it: both halves then end up
  // the same height whether or not each one has a bar to show.
  halfPress: { flex: 1 },
  halfCard: { flex: 1, gap: 4 },
  budgetRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  slice: { gap: 6 },
  sliceName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sliceAmount: { minWidth: 72, textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  eye: { padding: 6 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
});

const BADGE: Record<string, string> = { blue: '#3B82F6', emerald: '#10B981', amber: '#F59E0B', rose: '#F43F5E' };

export default function GatedDashboardScreen() {
  return (
    <RequirePermission permission="dashboard.view" title="Dashboard" redirect>
      <DashboardScreen />
    </RequirePermission>
  );
}
