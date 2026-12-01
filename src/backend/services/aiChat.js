import { supabase } from '@/backend/lib/supabase';

// Keep whole recent exchanges within the server's limits; older messages remain visible.
export function recentChatMessages(history, text) {
    const messages = [{ role: 'user', content: text }];
    let length = text.length;
    for (let index = history.length - 2; index >= 0 && messages.length < 11; index -= 2) {
        const pair = history.slice(index, index + 2);
        if (pair.length !== 2 || pair[0].role !== 'user' || pair[1].role !== 'assistant') break;
        const size = pair.reduce((sum, message) => sum + message.content.length, 0);
        if (length + size > 12_000) break;
        messages.unshift(...pair.map(({ role, content }) => ({ role, content })));
        length += size;
    }
    return messages;
}

export const aiChatService = {
    async send({ messages, timeZone, month, includeSpending }, signal) {
        const { data, error } = await supabase.functions.invoke('ai-chat', {
            body: { messages, timeZone, month, includeSpending }, signal,
        });
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        if (error) {
            let code = 'unavailable';
            try { code = (await error.context?.json())?.code || code; } catch { /* Gateway errors may be plain text. */ }
            if (error.context?.status === 401) code = 'unauthorized';
            const failure = new Error(code);
            failure.code = code;
            throw failure;
        }
        if (typeof data?.reply !== 'string' || !data.reply.trim()) {
            const failure = new Error('invalid_response');
            failure.code = 'invalid_response';
            throw failure;
        }
        return data;
    },
};
