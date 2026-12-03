import { AlertTriangle, ChevronRight, Download, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { apiErrorMessage } from '@/api/client';
import { exportBudgetRange } from '@/api/endpoints/budgets';
import { Header } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { MonthStepper } from '@/components/MonthStepper';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { useSheet } from '@/components/Sheet';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useBudgetSummary, useDeleteBudget } from '@/hooks/budgets';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { RequirePermission } from '@/components/RequirePermission';
import { useT } from '@/i18n';
import { BudgetSheet } from '@/sheets/BudgetSheet';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import { shareCsv } from '@/utils/csv';
import { useTheme } from '@/theme/useTheme';
import type { BudgetLine } from '@/types/api';
import { statusColor } from '@/utils/categoryStyle';
import { currentYm } from '@/utils/dates';
import { amountNumber, formatMoney } from '@/utils/money';

/** One `(category, month)` slot per row, plus the overall budget above them. */
function BudgetsScreen() {
  const t = useT();
  const theme = useTheme();
  const [month, setMonth] = useState(currentYm());
  const summary = useBudgetSummary(month);
  const sheet = useSheet();
  const [target, setTarget] = useState<BudgetLine | null>(null);

  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);

  /** Every line for the month on screen — the overall budget and each category spent in or budgeted — as a CSV. */
  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await exportBudgetRange(month, month);
      await shareCsv(
        `spendlog-budgets-${month}.csv`,
        ['Month', 'Category', 'Budget (USD)', 'Spent (USD)', 'Remaining (USD)', 'Status'],
        rows.map((row) => [row.month, row.name ?? t('Overall budget'), row.budget ?? '', row.spent, row.remaining ?? '', t(STATUS_LABELS[row.status])]),
      );
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    } finally {
      setExporting(false);
    }
  };
  const canCreate = useCan('budgets.create');
  const remove = useDeleteBudget();
  const confirmDelete = useConfirmDelete();
  const canUpdate = useCan('budgets.update');
  const canDelete = useCan('budgets.delete');
  /** A row opens the sheet only when there is something the account may do there. */
  const canOpen = (budget: string | null) => (budget === null ? canCreate : canUpdate || canDelete);

  const open = (line: BudgetLine | null) => {
    setTarget(line);
    sheet.present();
  };

  const overall = summary.data?.overall;
  const needle = query.trim().toLocaleLowerCase();
  const lines = (summary.data?.categories ?? []).filter((line) => !needle || (line.name ?? '').toLocaleLowerCase().includes(needle));
  const setLines = (summary.data?.categories ?? []).filter((line) => line.budget !== null);
  const setTotal = setLines.reduce((sum, line) => sum + amountNumber(line.budget), 0);

  return (
    <>
      <Screen
        scroll
        refreshing={summary.isRefetching && !summary.isPending}
        onRefresh={() => void summary.refetch()}
        contentContainerStyle={styles.content}
        header={<Header large title={t('Budgets')} right={
          <View style={styles.headerActions}>
            <IconButton icon={Download} onPress={() => void exportCsv()} accessibilityLabel={t('Export CSV')} />
          </View>
        } />}>
        <MonthStepper month={month} onChange={setMonth} />
        {summary.isPending ? (
          <>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={5} />
          </>
        ) : summary.isError ? (
          <Card>
            <ErrorState error={summary.error} onRetry={() => void summary.refetch()} compact />
          </Card>
        ) : summary.data && overall ? (
          <>
            {overall.status === 'over' && overall.budget !== null ? (
              <Card style={[styles.alert, { borderColor: theme.errorInk }]}>
                <AlertTriangle size={20} color={theme.errorInk} />
                <View style={styles.rowBody}>
                  <Txt weight="semibold" color={theme.errorInk}>
                    {t('Over budget')}
                  </Txt>
                  <Txt variant="label" faint={0.7}>
                    {t('You have spent :spent of your :budget overall budget — :over over.', {
                      spent: formatMoney(overall.spent),
                      budget: formatMoney(overall.budget),
                      over: formatMoney(overall.remaining),
                    })}
                  </Txt>
                </View>
              </Card>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={t('Overall budget')} disabled={!canOpen(overall.budget)} onPress={() => open(null)}>
              <Card style={styles.overall}>
                <View style={styles.rowBetween}>
                  <Txt variant="label" faint={0.6}>
                    {t('Overall budget')}
                  </Txt>
                  <View style={styles.rowTop}>
                    <StatusLabel status={overall.status} />
                    {canOpen(overall.budget) ? <ChevronRight size={18} color={theme.faint(0.3)} /> : null}
                  </View>
                </View>
                {overall.budget === null ? (
                  <>
                    <Txt variant="xl">{formatMoney(overall.spent)}</Txt>
                    <Txt faint={0.55}>{t('No budget set')}</Txt>
                  </>
                ) : (
                  <>
                    <Txt variant="xl">
                      {formatMoney(overall.spent)}
                      <Txt faint={0.5}>
                        {' '}
                        {t('of')} {formatMoney(overall.budget)}
                      </Txt>
                    </Txt>
                    <ProgressBar percent={overall.bar_percent} color={statusColor(overall.status)} />
                    <Txt variant="label" color={overall.status === 'over' ? theme.errorInk : theme.faint(0.6)}>
                      {overall.status === 'over'
                        ? t(':amount over budget', { amount: formatMoney(overall.remaining) })
                        : t(':amount left', { amount: formatMoney(overall.remaining) })}
                    </Txt>
                  </>
                )}
              </Card>
            </Pressable>

            <Card padded={false} style={styles.categories}>
              <View style={styles.categoriesHead}>
                <Txt variant="heading">{t('By category')}</Txt>
                {/* The sum of the category budgets that are set. */}
                {setLines.length > 0 ? (
                  <Txt variant="label" weight="semibold" color={theme.accent}>
                    {formatMoney(setTotal)}
                  </Txt>
                ) : null}
              </View>
              {summary.data.categories.length > 5 ? (
                <Input
                  placeholder={t('Filter categories')}
                  value={query}
                  onChangeText={setQuery}
                  left={<Search size={18} color={theme.faint(0.45)} />}
                  containerStyle={styles.filter}
                  accessibilityLabel={t('Filter categories')}
                />
              ) : null}
              {lines.length === 0 ? (
                <EmptyState compact title={needle ? t('No matching categories') : t('No categories yet')} />
              ) : (
                lines.map((line, index) => (
                  <BudgetRow
                    key={line.uuid}
                    line={line}
                    divider={index < lines.length - 1}
                    onPress={canOpen(line.budget) ? () => open(line) : undefined}
                    onLongPress={canDelete && line.budget_uuid ? () => void confirmDelete({ title: 'Remove this budget?', confirmLabel: 'Remove', success: 'Budget removed successfully.', run: () => remove.mutateAsync(line.budget_uuid as string) }) : undefined}
                  />
                ))
              )}
            </Card>
          </>
        ) : null}
      </Screen>
      <BudgetSheet sheetRef={sheet.ref} month={month} line={target} />
    </>
  );
}

const STATUS_LABELS: Record<BudgetLine['status'], string> = {
  none: 'No budget',
  ok: 'On track',
  warning: 'Near limit',
  over: 'Over budget',
};

function StatusLabel({ status }: { status: BudgetLine['status'] }) {
  const t = useT();
  if (status === 'none') return null;
  const color = statusColor(status);
  return (
    <View style={[styles.status, { backgroundColor: `${color}1F` }]}>
      <Txt variant="label" weight="semibold" color={color}>
        {t(STATUS_LABELS[status])}
      </Txt>
    </View>
  );
}

function BudgetRow({ line, divider, onPress, onLongPress }: { line: BudgetLine; divider: boolean; onPress?: () => void; onLongPress?: () => void }) {
  const t = useT();
  const theme = useTheme();
  const color = statusColor(line.status);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={line.name}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      style={({ pressed }) => [styles.row, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }, pressed && { opacity: 0.7 }]}>
      <View style={styles.rowTop}>
        <CategoryBadge color={line.color} icon={line.icon} size={38} />
        <View style={styles.rowBody}>
          <Txt weight="medium" numberOfLines={1}>
            {line.name}
          </Txt>
          <Txt variant="label" faint={0.55} numberOfLines={1}>
            {line.budget === null ? t('No budget set') : `${formatMoney(line.spent)} ${t('of')} ${formatMoney(line.budget)}`}
          </Txt>
        </View>
        {line.budget === null ? (
          onPress ? (
            <Txt variant="label" color={theme.accent}>
              {t('Set')}
            </Txt>
          ) : null
        ) : (
          <View style={styles.rowEnd}>
            <Txt variant="label" weight="semibold" color={line.status === 'over' ? theme.errorInk : theme.faint(0.6)}>
              {line.percent ?? 0}%
            </Txt>
            <StatusLabel status={line.status} />
          </View>
        )}
        {onPress ? <ChevronRight size={18} color={theme.faint(0.3)} /> : null}
      </View>
      {line.budget !== null ? <ProgressBar percent={line.bar_percent} color={color} height={6} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  content: { gap: 14, paddingTop: 4 },
  overall: { gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  categories: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },
  categoriesHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  row: { paddingVertical: 12, gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowBody: { flex: 1, gap: 2 },
  rowEnd: { alignItems: 'flex-end', gap: 4 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1 },
  status: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  filter: { marginVertical: 8 },
});

export default function GatedBudgetsScreen() {
  return (
    <RequirePermission permission="budgets.view" title="Budgets">
      <BudgetsScreen />
    </RequirePermission>
  );
}
