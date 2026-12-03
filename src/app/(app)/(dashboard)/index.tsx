import { useRouter } from 'expo-router';
import { Eye, EyeOff, Moon, Sun } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { HomeSpendingSummary } from '@/components/HomeSpendingSummary';
import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { ExpenseRow } from '@/components/ExpenseRow';
import { Fab } from '@/components/Fab';
import { MonthStepper } from '@/components/MonthStepper';
import { NotificationButton } from '@/components/NotificationButton';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { SpendingChart } from '@/components/SpendingChart';
import { ErrorState, Skeleton, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useIncomeSummary } from '@/hooks/incomes';
import { useOpenFromMenu } from '@/hooks/useOpenFromMenu';
import { useDashboard, useReport } from '@/hooks/overview';
import { RequirePermission } from '@/components/RequirePermission';
import { useT } from '@/i18n';
import { SummaryControlCard } from '@/components/SummaryControlCard';
import { useAmountsStore, useMoney } from '@/store/amounts';
import { useSessionStore } from '@/store/session';
import { useThemeStore } from '@/store/theme';
import { layout } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { Dashboard, Expense, Granularity } from '@/types/api';
import { categoryColor } from '@/utils/categoryStyle';
import { currentYm } from '@/utils/dates';
import { amountNumber, isNegative } from '@/utils/money';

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

  const spendingCard = (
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
  );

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
            <NotificationButton />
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
          <DashboardBody data={dashboard.data} month={month} onOpenExpense={openExpense} breakdownPeriod={breakdownPeriod} onBreakdownPeriod={setBreakdownPeriod} spendingCard={spendingCard} />
        ) : null}

        {(dashboard.isPending || dashboard.isError || !dashboard.data) && spendingCard}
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
  spendingCard,
}: {
  data: Dashboard;
  month: string;
  onOpenExpense: (expense: Expense | null) => void;
  breakdownPeriod: Granularity;
  onBreakdownPeriod: (period: Granularity) => void;
  spendingCard: ReactNode;
}) {
  const t = useT();
  // Masked while the hide-amounts toggle is on.
  const formatMoney = useMoney();
  const theme = useTheme();
  const router = useRouter();
  const negativeBalance = isNegative(data.balance);
  const plannedSavings = amountNumber(data.savings.planned) > 0;
  // The dashboard payload carries the month's income total but not where it
  // came from, so the breakdown the card leans on comes from the income
  // summary. It is the same call the income screen makes, so it is warm.
  const incomeSummary = useIncomeSummary(month);
  const topSource = incomeSummary.data?.by_source[0] ?? null;
  const incomeTotal = amountNumber(data.income.total);

  return (
    <>
      <HomeSpendingSummary data={data} month={month} onAddExpense={() => onOpenExpense(null)} />

      <SummaryControlCard
        data={data}
        negativeBalance={negativeBalance}
        plannedSavings={plannedSavings}
        topSource={topSource}
        incomeTotal={incomeTotal}
      />

      {spendingCard}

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
  pair: { flexDirection: 'row', gap: 14 },
  half: { flex: 1, gap: 4 },
  // The pressable carries the width, the card fills it: both halves then end up
  // the same height whether or not each one has a bar to show.
  halfPress: { flex: 1 },
  halfCard: { flex: 1, gap: 4 },
  grow: { flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  slice: { gap: 6 },
  sliceName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sliceAmount: { minWidth: 72, textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  eye: { padding: 6 },
});

export default function GatedDashboardScreen() {
  return (
    <RequirePermission permission="dashboard.view" title="Dashboard" redirect>
      <DashboardScreen />
    </RequirePermission>
  );
}
