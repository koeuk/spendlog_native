import { useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, Clock, HandHeart } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import type { LendingStatusFilter } from '@/api/endpoints/lendings';
import { Card } from '@/components/Card';
import { Fab } from '@/components/Fab';
import { Header } from '@/components/Header';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useTabBarInset } from '@/components/TabBar';
import { useLendings } from '@/hooks/lendings';
import { useT } from '@/i18n';
import { useLocaleStore } from '@/store/locale';
import { useCan } from '@/store/permissions';
import { layout, radius } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { Lending, LendingPerson } from '@/types/api';
import { dayLabel } from '@/utils/dates';
import { dueText } from '@/utils/lendingDue';
import { formatMoney } from '@/utils/money';

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/** Money I lent out: how much people owe me in total, and who owes what. */
export default function LendingsScreen() {
  const t = useT();
  const theme = useTheme();
  const router = useRouter();
  const locale = useLocaleStore((state) => state.locale);
  const tabBarInset = useTabBarInset();
  const canCreate = useCan('borrowings.create');
  const [status, setStatus] = useState<LendingStatusFilter>('open');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const query = useLendings(status);
  const summary = query.data?.summary;
  const people = query.data?.people ?? [];
  const openForm = () => router.push('/lending-form');
  const openLoan = (loan: Lending) => router.push(`/lendings/${loan.uuid}`);

  const pressPerson = (person: LendingPerson) => {
    // One loan: straight to it. Several: open the list under the name.
    if (person.loans.length === 1) {
      openLoan(person.loans[0]);
      return;
    }
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(person.key)) next.delete(person.key);
      else next.add(person.key);
      return next;
    });
  };

  const owedNothing = summary ? Number(summary.owed) <= 0 : false;

  return (
    <>
      <Screen padded={false} header={<Header title={t('Lending')} back />}>
        <FlatList
          data={people}
          keyExtractor={(person) => person.key}
          contentContainerStyle={[styles.list, { paddingBottom: layout.fabClearance + tabBarInset }]}
          refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isPending} onRefresh={() => void query.refetch()} tintColor={theme.accent} />}
          ListHeaderComponent={
            <View style={styles.top}>
              {query.isPending ? (
                <SkeletonCard lines={3} />
              ) : summary ? (
                <Card style={styles.summary}>
                  <Txt variant="label" faint={0.6}>
                    {t('People owe me')}
                  </Txt>
                  <Txt variant="display" color={owedNothing ? theme.text : theme.accent}>
                    {formatMoney(summary.owed)}
                  </Txt>
                  <Txt variant="label" faint={0.6}>
                    {owedNothing
                      ? t('Nobody owes you money right now.')
                      : summary.people_count === 1
                        ? t('From 1 person')
                        : t('From :count people', { count: summary.people_count })}
                    {summary.overdue_count > 0 ? (
                      <Txt variant="label" color={theme.errorInk}>
                        {' · '}
                        {t(':amount overdue', { amount: formatMoney(summary.overdue_amount) })}
                      </Txt>
                    ) : null}
                  </Txt>
                  <View style={[styles.stats, { borderTopColor: theme.hairline }]}>
                    <Stat label={t('Lent in total')} value={formatMoney(summary.lent)} />
                    <Stat label={t('Paid back to me')} value={formatMoney(summary.repaid)} tint={theme.accent} />
                  </View>
                </Card>
              ) : null}

              {summary && (summary.overdue_count > 0 || summary.due_soon_count > 0) ? (
                <View style={[styles.alert, { backgroundColor: summary.overdue_count > 0 ? 'rgba(220,38,38,0.10)' : 'rgba(217,119,6,0.10)' }]}>
                  <Clock size={16} color={summary.overdue_count > 0 ? theme.errorInk : '#D97706'} />
                  <Txt variant="label" color={summary.overdue_count > 0 ? theme.errorInk : '#B45309'} style={styles.grow}>
                    {[
                      summary.overdue_count > 0 ? t(':count loan(s) are late paying you back.', { count: summary.overdue_count }) : null,
                      summary.due_soon_count > 0 ? t(':count due back within 7 days.', { count: summary.due_soon_count }) : null,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </Txt>
                </View>
              ) : null}

              <Segmented
                options={[
                  { value: 'open', label: t('Still owe me') },
                  { value: 'overdue', label: t('Overdue') },
                  { value: 'settled', label: t('Paid back') },
                  { value: 'all', label: t('All') },
                ]}
                value={status}
                onChange={setStatus}
              />
              {people.length > 0 ? (
                <Txt variant="caption" faint={0.5} style={styles.sectionTitle}>
                  {t('Who owes me').toUpperCase()}
                </Txt>
              ) : null}
            </View>
          }
          renderItem={({ item: person, index }) => {
            const open = person.loans.length > 1 && expanded.has(person.key);
            const due = person.settled ? null : dueText(person, t, theme, locale);
            const discColor = person.overdue ? theme.errorInk : person.settled ? theme.faint(0.4) : theme.accent;
            return (
              <Card padded={false} style={[styles.rowCard, index === 0 && styles.firstRow, index === people.length - 1 && styles.lastRow]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={person.name}
                  accessibilityState={person.loans.length > 1 ? { expanded: open } : undefined}
                  onPress={() => pressPerson(person)}
                  style={({ pressed }) => [styles.person, index < people.length - 1 && !open && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }, pressed && { opacity: 0.7 }]}>
                  <View style={styles.personTop}>
                    <View style={[styles.avatar, { backgroundColor: theme.faint(0.06), borderColor: discColor }]}>
                      <Txt weight="bold" color={discColor}>
                        {initials(person.name)}
                      </Txt>
                    </View>
                    <View style={styles.grow}>
                      <Txt weight="semibold" numberOfLines={1}>
                        {person.name}
                      </Txt>
                      {person.settled ? (
                        <Txt variant="label" color={theme.accent} numberOfLines={1}>
                          {t('Paid you back in full')}
                        </Txt>
                      ) : (
                        <Txt variant="label" faint={0.55} numberOfLines={1}>
                          {t('Lent :lent · paid back :repaid', { lent: formatMoney(person.lent), repaid: formatMoney(person.repaid) })}
                        </Txt>
                      )}
                      {due ? (
                        <Txt variant="label" weight="semibold" color={due.color} numberOfLines={1}>
                          {due.text}
                        </Txt>
                      ) : null}
                    </View>
                    <View style={styles.figures}>
                      <Txt variant="heading" color={person.settled ? theme.faint(0.45) : theme.accent}>
                        {formatMoney(person.settled ? person.lent : person.owed)}
                      </Txt>
                      <Txt variant="caption" faint={0.45}>
                        {person.settled ? t('Paid back') : t('owes you')}
                      </Txt>
                    </View>
                    {person.loans.length > 1 ? (
                      open ? <ChevronDown size={16} color={theme.faint(0.4)} /> : <ChevronRight size={16} color={theme.faint(0.4)} />
                    ) : (
                      <ChevronRight size={16} color={theme.faint(0.4)} />
                    )}
                  </View>
                  {!person.settled && Number(person.repaid) > 0 ? <ProgressBar percent={person.percent_repaid} color={theme.accent} height={6} /> : null}
                </Pressable>

                {open ? (
                  <View style={[styles.loans, { backgroundColor: theme.faint(0.04) }, index < people.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
                    {person.loans.map((loan, i) => {
                      const loanDue = loan.settled ? null : dueText(loan, t, theme, locale);
                      return (
                        <Pressable
                          key={loan.uuid}
                          accessibilityRole="button"
                          onPress={() => openLoan(loan)}
                          style={({ pressed }) => [styles.loan, i < person.loans.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }, pressed && { opacity: 0.7 }]}>
                          <View style={styles.grow}>
                            <Txt weight="medium" numberOfLines={1}>
                              {t('Lent on :date', { date: dayLabel(loan.lent_on, locale) })}
                            </Txt>
                            <Txt variant="label" faint={0.55} numberOfLines={1}>
                              {[loan.settled ? t('Paid back') : t('of :amount', { amount: formatMoney(loan.amount) }), loan.note].filter(Boolean).join(' · ')}
                            </Txt>
                            {loanDue ? (
                              <Txt variant="label" color={loanDue.color} numberOfLines={1}>
                                {loanDue.text}
                              </Txt>
                            ) : null}
                          </View>
                          <Txt weight="semibold">{formatMoney(loan.settled ? loan.amount : loan.remaining)}</Txt>
                          <ChevronRight size={16} color={theme.faint(0.4)} />
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </Card>
            );
          }}
          ListEmptyComponent={
            query.isPending ? (
              <SkeletonCard lines={3} />
            ) : query.isError ? (
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            ) : (
              <EmptyState
                icon={HandHeart}
                title={status === 'open' && owedNothing && (summary?.settled_count ?? 0) === 0 ? t('No lending yet. When you lend someone money, add it here.') : t('Nothing found.')}
                actionLabel={canCreate && status === 'open' ? t('Add lending') : undefined}
                onAction={openForm}
              />
            )
          }
        />
      </Screen>
      {canCreate ? <Fab onPress={openForm} accessibilityLabel={t('Add lending')} /> : null}
    </>
  );
}

function Stat({ label, value, tint }: { label: string; value: string; tint?: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="caption" faint={0.55} numberOfLines={1}>
        {label}
      </Txt>
      <Txt weight="semibold" color={tint} numberOfLines={1}>
        {value}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: layout.pageInset },
  top: { gap: 14, paddingTop: 4, paddingBottom: 10 },
  summary: { gap: 6 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, gap: 2 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  sectionTitle: { paddingHorizontal: 4, letterSpacing: 0.6 },
  grow: { flex: 1, gap: 2 },
  rowCard: { borderRadius: 0 },
  firstRow: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  lastRow: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card, overflow: 'hidden' },
  person: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  personTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  figures: { alignItems: 'flex-end' },
  loans: { paddingLeft: 68, paddingRight: 14 },
  loan: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
});
