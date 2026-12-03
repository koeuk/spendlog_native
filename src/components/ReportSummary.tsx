import { TrendingDown, TrendingUp } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useCardHidden, useMoney, type AmountCard } from '@/store/amounts';
import { useTheme } from '@/theme/useTheme';
import type { Report } from '@/types/api';
import { rgba } from '@/utils/color';
import { amountNumber } from '@/utils/money';

import { AmountEye } from './AmountEye';
import { Card } from './Card';
import { CategoryBadge } from './CategoryBadge';
import { Txt } from './Txt';

/** The four headline figures from the budget project's Reports page. */
export function ReportSummary({ data }: { data: Report }) {
  const t = useT();
  const theme = useTheme();
  const totalMoney = useMoney('reportTotalSpent');
  const dailyMoney = useMoney('reportDailyAverage');
  const topMoney = useMoney('reportTopCategory');
  const totalHidden = useCardHidden('reportTotalSpent');
  const transactionsHidden = useCardHidden('reportTransactions');
  const topHidden = useCardHidden('reportTopCategory');
  const { stats } = data;
  const change = stats.change_percent;
  const top = data.breakdown.reduce<Report['breakdown'][number] | undefined>(
    (best, row) => !best || amountNumber(row.total) > amountNumber(best.total) ? row : best,
    undefined,
  );

  return (
    <View style={styles.summary}>
      <Txt variant="label" faint={0.6}>{data.period_label}</Txt>
      <View style={styles.grid}>
        <SummaryCard label={t('Total spent')} card="reportTotalSpent" accent>
          <Txt variant="title" color={theme.onAccent} numberOfLines={1} adjustsFontSizeToFit>{totalMoney(stats.total)}</Txt>
          {change === null ? (
            <Txt variant="caption" color={rgba(theme.onAccent, 0.7)}>{t('No earlier period to compare.')}</Txt>
          ) : (
            <>
              <View style={styles.change}>
                {!totalHidden && (change > 0 ? <TrendingUp size={14} color={theme.onAccent} /> : <TrendingDown size={14} color={theme.onAccent} />)}
                <Txt variant="caption" color={theme.onAccent}>{totalHidden ? '••%' : `${change > 0 ? '+' : ''}${change}%`}</Txt>
              </View>
              <Txt variant="caption" color={rgba(theme.onAccent, 0.7)}>
                {t(stats.previous_is_partial ? 'vs :period so far' : 'vs :period', { period: stats.previous_label || t('Previous') })}
              </Txt>
            </>
          )}
        </SummaryCard>
        <SummaryCard label={t('Daily average')} card="reportDailyAverage">
          <Txt variant="title" color={theme.text} numberOfLines={1} adjustsFontSizeToFit>{dailyMoney(stats.daily_average)}</Txt>
          <Txt variant="caption" color={rgba(theme.text, 0.7)}>{t('Over elapsed days only.')}</Txt>
        </SummaryCard>
        <SummaryCard label={t('Transactions')} card="reportTransactions">
          <Txt variant="title" color={theme.text} numberOfLines={1} adjustsFontSizeToFit>{transactionsHidden ? '••••' : stats.count}</Txt>
        </SummaryCard>
        <SummaryCard label={t('Top category')} card="reportTopCategory">
          {top ? (
            <>
              <View style={styles.top}>
                <CategoryBadge color={top.color} icon={top.icon} size={28} />
                <Txt weight="semibold" color={theme.text} numberOfLines={2} style={styles.label}>{top.name}</Txt>
              </View>
              <Txt variant="caption" color={rgba(theme.text, 0.7)}>{topHidden ? '•••• · ••%' : `${topMoney(top.total)} · ${top.share}%`}</Txt>
            </>
          ) : <Txt variant="title" color={rgba(theme.text, 0.7)}>—</Txt>}
        </SummaryCard>
      </View>
    </View>
  );
}

function SummaryCard({ label, card, children, accent = false }: { label: string; card: AmountCard; children: ReactNode; accent?: boolean }) {
  const theme = useTheme();
  return (
    <Card style={[styles.card, {
      backgroundColor: accent ? theme.accent : theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.9)',
      borderColor: accent ? theme.accent : theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
    }]}>
      <View style={styles.heading}>
        <Txt variant="label" color={rgba(accent ? theme.onAccent : theme.text, 0.75)} style={styles.label}>{label}</Txt>
        <AmountEye card={card} size={14} color={rgba(accent ? theme.onAccent : theme.text, 0.75)} />
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { width: '47%', flexGrow: 1, minWidth: 0, minHeight: 130, padding: 14, gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { flex: 1 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
