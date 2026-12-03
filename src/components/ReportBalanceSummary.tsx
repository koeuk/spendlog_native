import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { getReportBalance } from '@/api/endpoints/reports';
import { useT } from '@/i18n';
import { useMoney, type AmountCard } from '@/store/amounts';
import { useTheme } from '@/theme/useTheme';
import type { Report } from '@/types/api';
import { rgba } from '@/utils/color';
import { amountNumber } from '@/utils/money';

import { AmountEye } from './AmountEye';
import { Card } from './Card';
import { ErrorState, SkeletonCard } from './States';
import { Txt } from './Txt';

/** A balance card followed by separate carryover and income cards. */
export function ReportBalanceSummary({ data }: { data: Report }) {
  const t = useT();
  const theme = useTheme();
  const balanceMoney = useMoney('reportBalance');
  const balance = useQuery({
    queryKey: ['reports', 'balance', data.granularity, data.anchor, data.stats.total],
    queryFn: () => getReportBalance({ period: data.granularity, at: data.anchor }, data.stats.total),
  });

  if (balance.isPending) return <SkeletonCard lines={5} />;
  if (balance.isError) return <Card><ErrorState error={balance.error} onRetry={() => void balance.refetch()} compact /></Card>;
  const ledger = balance.data;

  return (
    <View style={styles.summary}>
      <Card style={[styles.card, {
        backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : '#ffffff',
        borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
      }]}>
        <View style={styles.header}>
          <Txt variant="heading" color={rgba(theme.text, 0.75)}>{t('My Balance')}</Txt>
        </View>
        <View style={styles.amount}>
          <Txt variant="display" style={styles.figure} numberOfLines={1} adjustsFontSizeToFit color={theme.text}>
            {balanceMoney(ledger.closing, 'signed')}
          </Txt>
          <AmountEye card="reportBalance" size={18} color={rgba(theme.text, 0.75)} />
        </View>
        <Txt variant="caption" color={rgba(theme.text, 0.7)}>
          {ledger.mode === 'now'
            ? t('Tracking current balance from :date', { date: ledger.startDate })
            : t('Balance after :period', { period: data.period_label })}
        </Txt>
        {amountNumber(ledger.repaid) > 0 && <Txt variant="caption" color={rgba(theme.text, 0.7)}>{t('Repayments')}: {balanceMoney(ledger.repaid)}</Txt>}
      </Card>
      <View style={styles.grid}>
        <BalanceMetric label={t('Carryover')} card="reportCarryover" value={ledger.carryover} />
        <BalanceMetric label={t('Income')} card="reportIncome" value={ledger.income} />
      </View>
    </View>
  );
}

function BalanceMetric({ label, card, value }: { label: string; card: AmountCard; value: string }) {
  const theme = useTheme();
  const money = useMoney(card);
  return (
    <Card style={[styles.metric, {
      backgroundColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : '#ffffff',
      borderColor: theme.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
    }]}>
      <View style={styles.metricHeader}><Txt variant="label" color={rgba(theme.text, 0.75)} style={styles.figure}>{label}</Txt><AmountEye card={card} size={14} color={rgba(theme.text, 0.75)} /></View>
      <Txt variant="heading" numberOfLines={1} adjustsFontSizeToFit color={theme.text}>
        {money(value, 'signed')}
      </Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 12 },
  card: { gap: 10 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  figure: { flex: 1 },
  grid: { flexDirection: 'row', gap: 12 },
  metric: { flex: 1, minWidth: 0, gap: 8, padding: 14 },
  metricHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
