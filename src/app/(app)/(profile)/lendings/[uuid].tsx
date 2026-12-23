import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleCheck, Pencil, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Card } from '@/components/Card';
import { Header } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { ListRow } from '@/components/ListRow';
import { PillButton } from '@/components/PillButton';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useDeleteLending, useDeleteLendingRepayment, useLending } from '@/hooks/lendings';
import { useT } from '@/i18n';
import { useLocaleStore } from '@/store/locale';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';
import type { Repayment } from '@/types/api';
import { confirm } from '@/utils/confirm';
import { longDate } from '@/utils/dates';
import { dueText } from '@/utils/lendingDue';
import { formatMoney } from '@/utils/money';

/** One loan I made, with what has been paid back so far. */
export default function LendingDetailScreen() {
  const t = useT();
  const theme = useTheme();
  const router = useRouter();
  const locale = useLocaleStore((state) => state.locale);
  const canUpdate = useCan('borrowings.update');
  const canDelete = useCan('borrowings.delete');
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const query = useLending(uuid);
  const removeLending = useDeleteLending();
  const removeRepayment = useDeleteLendingRepayment();
  const lending = query.data;
  const due = lending && !lending.settled ? dueText(lending, t, theme, locale) : null;

  const destroy = async () => {
    if (!lending) return;
    const ok = await confirm({ title: t('Delete this lending?'), message: t(':name (:amount) and every payment against it will be removed. This cannot be undone.', { name: lending.borrower, amount: formatMoney(lending.amount) }), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await removeLending.mutateAsync(lending.uuid);
      toast(t('Lending deleted.'), 'success');
      router.back();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const destroyRepayment = async (repayment: Repayment) => {
    const ok = await confirm({ title: t('Delete this payment?'), message: formatMoney(repayment.amount), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await removeRepayment.mutateAsync(repayment.uuid);
      toast(t('Payment deleted.'), 'success');
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  return (
    <Screen
      scroll
      refreshing={query.isRefetching && !query.isPending}
      onRefresh={() => void query.refetch()}
      contentContainerStyle={styles.content}
      header={
        <Header
          title={lending?.borrower ?? t('Lending')}
          back
          right={lending && canUpdate ? <IconButton icon={Pencil} onPress={() => router.push({ pathname: '/lending-form', params: { uuid } })} accessibilityLabel={t('Edit')} /> : undefined}
        />
      }>
      {query.isPending ? (
        <SkeletonCard lines={4} />
      ) : query.isError ? (
        <Card>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
        </Card>
      ) : lending ? (
        <>
          <Card style={styles.section}>
            <Txt variant="label" faint={0.6}>
              {lending.settled ? t(':name paid you back in full', { name: lending.borrower }) : t(':name still owes you', { name: lending.borrower })}
            </Txt>
            <Txt variant="display" color={lending.settled ? theme.text : lending.overdue ? theme.errorInk : theme.accent}>
              {formatMoney(lending.settled ? lending.amount : lending.remaining)}
            </Txt>
            <ProgressBar percent={lending.percent_repaid} color={lending.settled ? theme.faint(0.3) : lending.overdue ? theme.errorInk : theme.accent} />
            <Txt variant="label" faint={0.6}>
              {t('Paid back :repaid of :amount', { repaid: formatMoney(lending.repaid), amount: formatMoney(lending.amount) })} · {lending.percent_repaid}%
            </Txt>
            <View style={styles.facts}>
              <Fact label={t('Lent on')} value={longDate(lending.lent_on, locale)} />
              <Fact label={t('Pay back by')} value={lending.due_on ? (due && (lending.overdue || lending.due_soon) ? `${longDate(lending.due_on, locale)} · ${due.text}` : longDate(lending.due_on, locale)) : t('No due date')} tint={due && (lending.overdue || lending.due_soon) ? due.color : undefined} />
              {lending.note ? <Fact label={t('Note')} value={lending.note} /> : null}
            </View>
            {lending.settled ? (
              <View style={styles.settled}>
                <CircleCheck size={18} color={theme.accent} />
                <Txt variant="label" color={theme.accent}>
                  {t('Paid back in full.')}
                </Txt>
              </View>
            ) : canUpdate ? (
              <PillButton label={t('They paid me back')} icon={Plus} onPress={() => router.push({ pathname: '/lending-repayment-form', params: { uuid } })} block />
            ) : null}
          </Card>

          <Card padded={false} style={styles.ledger}>
            <Txt variant="heading" style={styles.ledgerTitle}>
              {t('Payments received')}
            </Txt>
            {(lending.repayments ?? []).length === 0 ? (
              <Txt faint={0.5} style={styles.ledgerEmpty}>
                {t('Nothing paid back yet.')}
              </Txt>
            ) : (
              (lending.repayments ?? []).map((repayment, index, all) => (
                <ListRow
                  key={repayment.uuid}
                  title={`+${formatMoney(repayment.amount)}`}
                  titleColor={theme.accent}
                  subtitle={[longDate(repayment.paid_on, locale), repayment.note].filter(Boolean).join(' · ')}
                  divider={index < all.length - 1}
                  onLongPress={canUpdate ? () => void destroyRepayment(repayment) : undefined}
                  accessibilityLabel={t('Repayment of :amount', { amount: formatMoney(repayment.amount) })}
                />
              ))
            )}
          </Card>
          {canDelete ? <PillButton label={t('Delete lending')} variant="danger" onPress={destroy} loading={removeLending.isPending} block /> : null}
        </>
      ) : null}
    </Screen>
  );
}

function Fact({ label, value, tint }: { label: string; value: string; tint?: string }) {
  return (
    <View style={styles.fact}>
      <Txt variant="label" faint={0.55} style={styles.factLabel}>
        {label}
      </Txt>
      <Txt color={tint} style={styles.factValue}>
        {value}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  section: { gap: 10 },
  facts: { gap: 8, marginTop: 4 },
  fact: { flexDirection: 'row', gap: 12 },
  factLabel: { width: 96 },
  factValue: { flex: 1 },
  settled: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  ledger: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  ledgerTitle: { marginBottom: 4 },
  ledgerEmpty: { paddingVertical: 12 },
});
