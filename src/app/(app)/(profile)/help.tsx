import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, CircleHelp, FileText } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { getHelpPage, type HelpPageSlug } from '@/api/endpoints/pages';
import { localized } from '@/backend/lib/i18n';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useFaqs } from '@/hooks/overview';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/useTheme';

type HelpTab = HelpPageSlug | 'faq';

/** Published information and answers, in the app's language. */
export default function HelpScreen() {
  const t = useT();
  const theme = useTheme();
  const faqs = useFaqs();
  const [tab, setTab] = useState<HelpTab>('privacy');
  const [open, setOpen] = useState<string | null>(null);
  const visible = (faqs.data ?? []).filter((faq) => faq.status === 'published');

  return (
    <Screen
      scroll
      refreshing={tab === 'faq' && faqs.isRefetching && !faqs.isPending}
      onRefresh={tab === 'faq' ? () => void faqs.refetch() : undefined}
      contentContainerStyle={styles.content}
      header={<Header title={t('Help & About')} back />}>
      <Segmented<HelpTab>
        options={[
          { value: 'privacy', label: t('Privacy') },
          { value: 'faq', label: t('FAQ') },
          { value: 'about', label: t('About') },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab !== 'faq' ? <PublishedPage key={tab} slug={tab} /> : faqs.isPending ? (
        <SkeletonCard lines={4} />
      ) : faqs.isError ? (
        <Card>
          <ErrorState error={faqs.error} onRetry={() => void faqs.refetch()} compact />
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState icon={CircleHelp} title={t('Nothing here yet. Check back soon.')} />
      ) : (
        <Card padded={false} style={styles.card}>
          {visible.map((faq, index) => {
            const expanded = open === faq.uuid;
            return (
              <Pressable
                key={faq.uuid}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setOpen(expanded ? null : faq.uuid)}
                style={[styles.row, index < visible.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.hairline }]}>
                <View style={styles.question}>
                  <Txt weight="medium" style={styles.grow}>
                    {faq.question}
                  </Txt>
                  {expanded ? <ChevronUp size={18} color={theme.faint(0.4)} /> : <ChevronDown size={18} color={theme.faint(0.4)} />}
                </View>
                {expanded ? (
                  <Txt faint={0.7} style={styles.answer}>
                    {faq.answer}
                  </Txt>
                ) : null}
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

function PublishedPage({ slug }: { slug: HelpPageSlug }) {
  const t = useT();
  const page = useQuery({
    queryKey: ['pages', 'published', slug],
    queryFn: () => getHelpPage(slug),
    staleTime: 5 * 60_000,
  });

  if (page.isPending) return <SkeletonCard lines={5} />;
  if (page.isError) return <Card><ErrorState error={page.error} onRetry={() => void page.refetch()} compact /></Card>;
  const body = localized(page.data?.body);
  if (!body) return <EmptyState icon={FileText} title={t('Nothing here yet. Check back soon.')} />;

  return (
    <Card style={styles.page}>
      <Txt variant="heading">{localized(page.data?.title) || t(slug === 'privacy' ? 'Privacy' : 'About')}</Txt>
      <Txt selectable faint={0.75}>{body}</Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  page: { gap: 14 },
  card: { paddingHorizontal: 16 },
  row: { paddingVertical: 14, gap: 8 },
  question: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1 },
  answer: { paddingRight: 24 },
});
