import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useCardHidden, useMoney } from '@/store/amounts';
import { useLocaleStore } from '@/store/locale';
import { useCan } from '@/store/permissions';
import { useTheme } from '@/theme/useTheme';
import type { Dashboard } from '@/types/api';
import { budgetPace } from '@/utils/budgetPace';
import { statusColor } from '@/utils/categoryStyle';
import { rgba } from '@/utils/color';
import { monthLabel } from '@/utils/dates';
import { amountNumber } from '@/utils/money';

import { AmountEye } from './AmountEye';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';
import { Txt } from './Txt';

/** Monthly budget meter and a separate Today card, following the web dashboard. */
export function HomeSpendingSummary({ data, month, onAddExpense }: { data: Dashboard; month: string; onAddExpense: () => void }) {
  const t = useT();
  const theme = useTheme();
  const router = useRouter();
  const locale = useLocaleStore((s) => s.locale);
  const monthMoney = useMoney('month');
  const todayMoney = useMoney('today');
  const monthHidden = useCardHidden('month');
  const canAddExpense = useCan('expenses.create');
  const overall = data.summary.overall;
  const displayedMonth = data.budget_month || month;
  const pace = budgetPace(displayedMonth, data.today.date, overall.budget === null ? null : amountNumber(overall.budget), amountNumber(overall.spent));
  // Flat soft white, not glass: the two headline cards read the same on every platform.
  const softCard = {
    backgroundColor: theme.isDark ? theme.surface : 'rgba(255, 255, 255, 0.9)',
    borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)',
  };
  const onAccentMuted = rgba(theme.text, 0.75);

  return (
    <View style={styles.stack}>
      <Card style={[styles.month, softCard]}>
        <View style={styles.rowBetween}>
          <Txt variant="caption" weight="semibold" color={onAccentMuted} style={styles.eyebrow}>
            {displayedMonth === data.current_month ? t('This month') : monthLabel(displayedMonth, locale)}
          </Txt>
          <AmountEye card="month" color={onAccentMuted} />
        </View>
        <View style={styles.amountRow}>
          <Txt variant="display" color={theme.text} style={styles.largeAmount} numberOfLines={1} adjustsFontSizeToFit>{monthMoney(overall.spent)}</Txt>
          {overall.budget !== null && <Txt variant="label" color={onAccentMuted}>{t('of')} {monthMoney(overall.budget)}</Txt>}
        </View>
        {overall.budget === null ? (
          <View style={styles.rowBetween}>
            <Txt variant="label" color={onAccentMuted} style={styles.grow}>{t('No budget set')}</Txt>
            <Pressable accessibilityRole="button" onPress={() => router.push('/budgets')} style={[styles.setBudget, { backgroundColor: rgba(theme.text, 0.12) }]}>
              <Txt variant="label" weight="semibold" color={theme.text}>{t('Set a budget')}</Txt>
            </Pressable>
          </View>
        ) : (
          <View style={styles.meter}>
            <View>
              <ProgressBar percent={overall.bar_percent} color={statusColor(overall.status)} height={10} trackColor={rgba(theme.text, 0.1)} />
              {pace && <View pointerEvents="none" style={[styles.marker, { left: `${Math.min(99, pace.marker)}%`, backgroundColor: rgba(theme.text, 0.4) }]} />}
            </View>
            <View style={styles.rowBetween}>
              <Txt weight="bold" color={theme.text} style={styles.grow}>
                {t(amountNumber(overall.remaining) < 0 ? ':amount over budget' : ':amount left', { amount: monthMoney(overall.remaining) })}
              </Txt>
              <Txt variant="caption" color={onAccentMuted}>{monthHidden ? '••%' : overall.percent === null ? '—' : `${overall.percent}%`}</Txt>
            </View>
            {pace && <Txt variant="caption" color={onAccentMuted}>
              {t('Day :day of :days', { day: pace.day, days: pace.days })} · {t(pace.under ? ':amount under an even pace' : ':amount ahead of an even pace', { amount: monthMoney(pace.delta) })}
            </Txt>}
          </View>
        )}
      </Card>
      <Card style={[styles.today, softCard]}>
        <View style={styles.rowBetween}>
          <Txt variant="caption" weight="semibold" faint={0.6} style={styles.eyebrow}>{t('Today')}</Txt>
          <AmountEye card="today" />
        </View>
        <View style={styles.todayAmount}>
          <Txt variant="display" style={styles.largeAmount} numberOfLines={1} adjustsFontSizeToFit>{todayMoney(data.today.total)}</Txt>
          {pace && <Txt variant="caption" faint={0.55}>{t('of a :amount daily pace', { amount: todayMoney(pace.daily) })}</Txt>}
        </View>
        {canAddExpense && <Pressable accessibilityRole="button" onPress={onAddExpense} style={({ pressed }) => [styles.addExpense, { backgroundColor: theme.accent, opacity: pressed ? 0.8 : 1 }]}>
          <Plus size={18} color={theme.onAccent} />
          <Txt variant="label" weight="semibold" color={theme.onAccent}>{t('Add an expense')}</Txt>
        </Pressable>}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  month: { gap: 12, padding: 22 },
  today: { gap: 14, padding: 22 },
  eyebrow: { textTransform: 'uppercase', letterSpacing: 1.4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, rowGap: 2 },
  largeAmount: { fontSize: 40, lineHeight: 48, maxWidth: '100%' },
  meter: { gap: 10, marginTop: 6 },
  marker: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  grow: { flex: 1 },
  setBudget: { borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  todayAmount: { gap: 2 },
  addExpense: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 12, marginTop: 6 },
});
