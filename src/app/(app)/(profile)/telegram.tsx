import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { telegramNotificationsService as telegram } from '@/backend/services/telegramNotifications';
import { Card } from '@/components/Card';
import { Chips } from '@/components/Chips';
import { Header } from '@/components/Header';
import { Input } from '@/components/Input';
import { PillButton } from '@/components/PillButton';
import { Screen } from '@/components/Screen';
import { ErrorState, SkeletonCard } from '@/components/States';
import { Txt } from '@/components/Txt';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';

interface TelegramSettings {
  enabled: boolean;
  bot_username: string;
  bot_token_hint: string;
  has_bot_token: boolean;
  chat_id: string;
  notify_habits: boolean;
  notify_budget: boolean;
  notify_borrowings: boolean;
  notify_expenses: boolean;
  expense_alert_threshold: number;
  last_error?: string | null;
}

const TOGGLES: { key: keyof TelegramSettings; label: string }[] = [
  { key: 'notify_budget', label: 'When a budget is nearly spent or over' },
  { key: 'notify_borrowings', label: 'When a repayment is due or overdue' },
  { key: 'notify_habits', label: 'Habit reminders and check-ins' },
  { key: 'notify_expenses', label: 'Every large expense' },
];

/**
 * Alerts to your own Telegram bot (shared `telegram-notify` function). Create a
 * bot with @BotFather, paste its token, message the bot once, then find the chat.
 */
export default function TelegramScreen() {
  const t = useT();
  const theme = useTheme();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['telegram'], queryFn: async () => (await telegram.getSettings({ force: true })) as TelegramSettings });
  // Edits start from the saved settings; null means nothing changed yet.
  const [draft, setForm] = useState<TelegramSettings | null>(null);
  const form = draft ?? query.data ?? null;
  const [token, setToken] = useState('');
  const [chats, setChats] = useState<{ id: string; label: string }[]>([]);
  const [busy, setBusy] = useState<'save' | 'detect' | 'test' | 'summary' | null>(null);

  const run = async (kind: NonNullable<typeof busy>, job: () => Promise<void>) => {
    setBusy(kind);
    try {
      await job();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run('save', async () => {
      if (!form) return;
      await telegram.saveSettings({ ...form, bot_token: token || undefined });
      setToken('');
      await client.invalidateQueries({ queryKey: ['telegram'] });
      setForm(null);
      toast(t('Telegram settings saved.'), 'success');
    });

  const detect = () =>
    run('detect', async () => {
      const result = (await telegram.detectChats(token)) as { chats?: { id: string; label: string }[] };
      const found = result?.chats ?? [];
      setChats(found);
      if (found.length === 0) toast(t('No chats found. Send your bot a message first, then try again.'), 'error');
      else if (found.length === 1 && form) setForm({ ...form, chat_id: found[0].id });
    });

  const test = () =>
    run('test', async () => {
      await telegram.sendTestAlert({ bot_token: token, chat_id: form?.chat_id ?? '' });
      toast(t('Test message sent. Check Telegram.'), 'success');
    });

  const summary = () =>
    run('summary', async () => {
      await telegram.sendDailySummary();
      toast(t('Summary sent.'), 'success');
    });

  return (
    <Screen scroll contentContainerStyle={styles.content} header={<Header title={t('Telegram alerts')} back />}>
      {query.isPending || !form ? (
        query.isError ? (
          <Card>
            <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
          </Card>
        ) : (
          <SkeletonCard lines={6} />
        )
      ) : (
        <>
          <Card style={styles.section}>
            <View style={styles.row}>
              <Txt weight="semibold" style={styles.grow}>
                {t('Send alerts to Telegram')}
              </Txt>
              <Switch value={form.enabled} onValueChange={(enabled) => setForm({ ...form, enabled })} trackColor={{ true: theme.accent }} thumbColor="#FFFFFF" />
            </View>
            <Txt variant="label" faint={0.6}>
              {t('1. In Telegram, open @BotFather and create a bot. 2. Paste its token below. 3. Send your bot any message. 4. Tap "Find my chat".')}
            </Txt>
          </Card>

          <Card style={styles.section}>
            <Input
              label={t('Bot token')}
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder={form.has_bot_token ? t('Saved (:hint) — paste to replace', { hint: form.bot_token_hint || '…' }) : '123456789:ABC…'}
            />
            {form.bot_username ? (
              <Txt variant="label" faint={0.6}>
                {t('Bot: @:name', { name: form.bot_username })}
              </Txt>
            ) : null}
            <Input label={t('Chat ID')} value={form.chat_id} onChangeText={(chat_id) => setForm({ ...form, chat_id })} keyboardType="numbers-and-punctuation" />
            <Chips options={chats.map((c) => c.label)} selected={chats.find((c) => c.id === form.chat_id)?.label} onSelect={(label) => setForm({ ...form, chat_id: chats.find((c) => c.label === label)?.id ?? form.chat_id })} />
            <View style={styles.buttons}>
              <PillButton label={t('Find my chat')} variant="tonal" size="sm" onPress={detect} loading={busy === 'detect'} />
              <PillButton label={t('Send a test')} icon={Send} variant="tonal" size="sm" onPress={test} loading={busy === 'test'} />
            </View>
            {form.last_error ? (
              <Txt variant="label" color={theme.errorInk}>
                {form.last_error}
              </Txt>
            ) : null}
          </Card>

          <Card style={styles.section}>
            <Txt variant="heading">{t('What to send')}</Txt>
            {TOGGLES.map((toggle) => (
              <View key={toggle.key} style={styles.row}>
                <Txt style={styles.grow}>{t(toggle.label)}</Txt>
                <Switch value={Boolean(form[toggle.key])} onValueChange={(on) => setForm({ ...form, [toggle.key]: on })} trackColor={{ true: theme.accent }} thumbColor="#FFFFFF" />
              </View>
            ))}
            {form.notify_expenses ? (
              <Input
                label={t('Only expenses of at least (USD)')}
                value={String(form.expense_alert_threshold || '')}
                onChangeText={(text) => setForm({ ...form, expense_alert_threshold: Number(text.replace(/[^\d.]/g, '')) || 0 })}
                keyboardType="decimal-pad"
                placeholder="0"
              />
            ) : null}
          </Card>

          <PillButton label={t('Save')} onPress={save} loading={busy === 'save'} block />
          <PillButton label={t('Send today’s summary now')} variant="ghost" onPress={summary} loading={busy === 'summary'} block />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4, paddingBottom: 24 },
  section: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  grow: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
