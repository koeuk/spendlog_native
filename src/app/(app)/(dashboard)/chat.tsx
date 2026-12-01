import { Bot, Send, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { aiChatService, recentChatMessages } from '@/backend/services/aiChat';
import { Header } from '@/components/Header';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';
import { useTabBarInset } from '@/components/TabBar';
import { Txt } from '@/components/Txt';
import { useT } from '@/i18n';
import { layout } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { currentYm } from '@/utils/dates';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  failed?: boolean;
}

const ERRORS: Record<string, string> = {
  rate_limited: 'Too many questions at once. Wait a minute and try again.',
  forbidden: 'Your account is not allowed to use the AI chat.',
  not_configured: 'The AI chat is not set up on the server yet.',
  unauthorized: 'Your session expired. Sign in again.',
  invalid_input: 'That message is too long. Try a shorter question.',
  timeout: 'The AI took too long. Try again.',
};

const SUGGESTIONS = ['Where did most of my money go this month?', 'How can I spend less on food?', 'Am I on track with my budget?'];

/** Questions about your own spending, answered by the shared `ai-chat` edge function. */
function ChatScreen() {
  const t = useT();
  const theme = useTheme();
  const tabBarInset = useTabBarInset();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [includeSpending, setIncludeSpending] = useState(true);
  const list = useRef<FlatList<Message>>(null);
  const nextId = useRef(0);
  const id = (prefix: string) => `${prefix}${(nextId.current += 1)}`;

  const send = async (raw?: string) => {
    const content = (raw ?? text).trim();
    if (!content || busy) return;
    setText('');
    const history = messages.filter((m) => !m.failed);
    const mine: Message = { id: id('u'), role: 'user', content };
    setMessages([...history, mine]);
    setBusy(true);
    try {
      const data = await aiChatService.send({
        messages: recentChatMessages(history, content),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        month: currentYm(),
        includeSpending,
      });
      setMessages((current) => [...current, { id: id('a'), role: 'assistant', content: data.reply }]);
    } catch (error) {
      const code = (error as { code?: string }).code ?? 'unavailable';
      setMessages((current) => [
        ...current.map((m) => (m.id === mine.id ? { ...m, failed: true } : m)),
        { id: id('e'), role: 'assistant', content: t(ERRORS[code] ?? 'The AI could not answer right now. Try again.'), failed: true },
      ]);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
    }
  };

  return (
    <Screen
      padded={false}
      header={<Header title={t('Ask AI')} back right={messages.length ? <IconButton icon={Trash2} onPress={() => setMessages([])} accessibilityLabel={t('Clear chat')} /> : undefined} />}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={80}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={[styles.list, messages.length === 0 && styles.flexGrow]}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <View style={styles.empty}>
              <EmptyState icon={Bot} title={t('Ask about your money')} subtitle={t('Answers use your own spending for the month. Check anything important.')} />
              {SUGGESTIONS.map((s) => (
                <Pressable key={s} accessibilityRole="button" onPress={() => void send(t(s))} style={[styles.suggestion, { borderColor: theme.hairline }]}>
                  <Txt variant="label">{t(s)}</Txt>
                </Pressable>
              ))}
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.role === 'user';
            return (
              <View
                style={[
                  styles.bubble,
                  mine ? [styles.mine, { backgroundColor: theme.accent }] : [styles.theirs, { backgroundColor: theme.faint(0.06) }],
                  item.failed && !mine && { backgroundColor: 'transparent', borderWidth: 1, borderColor: theme.errorInk },
                ]}>
                <Txt color={mine ? '#FFFFFF' : item.failed ? theme.errorInk : theme.text} selectable>
                  {item.content}
                </Txt>
              </View>
            );
          }}
          ListFooterComponent={
            busy ? (
              <View style={[styles.bubble, styles.theirs, { backgroundColor: theme.faint(0.06) }]}>
                <Txt faint={0.5}>{t('Thinking…')}</Txt>
              </View>
            ) : undefined
          }
        />
        <View style={[styles.composer, { borderTopColor: theme.hairline, paddingBottom: 10 + tabBarInset }]}>
          <View style={styles.toggle}>
            <Switch value={includeSpending} onValueChange={setIncludeSpending} trackColor={{ true: theme.accent }} thumbColor="#FFFFFF" />
            <Txt variant="label" faint={0.6} style={styles.flex}>
              {t('Share this month’s spending totals with the AI')}
            </Txt>
          </View>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Input value={text} onChangeText={setText} placeholder={t('Ask a question')} maxLength={2000} returnKeyType="send" onSubmitEditing={() => void send()} editable={!busy} />
            </View>
            <IconButton icon={Send} onPress={() => void send()} accessibilityLabel={t('Send')} active />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

export default function GatedChatScreen() {
  return (
    <RequirePermission permission="chat.use" title="Ask AI">
      <ChatScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexGrow: { flexGrow: 1 },
  list: { paddingHorizontal: layout.pageInset, paddingVertical: 12, gap: 8 },
  empty: { flex: 1, justifyContent: 'center', gap: 8 },
  suggestion: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: layout.pageInset, paddingTop: 8, gap: 6 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
