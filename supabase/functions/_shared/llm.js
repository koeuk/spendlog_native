// Picks the chat-completions provider. Gemini wins when GEMINI_API_KEY is set;
// otherwise Groq. Both speak the OpenAI chat-completions format.
export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
export const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';

/** kind: 'chat' (AI chat) or 'draft' (expense extraction). Returns null when no key is configured. */
export function resolveLlm(env, kind = 'chat') {
    const geminiKey = env('GEMINI_API_KEY');
    if (geminiKey) {
        return {
            provider: 'gemini',
            url: GEMINI_URL,
            key: geminiKey,
            model: (kind === 'chat' && env('GEMINI_CHAT_MODEL')) || env('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL,
        };
    }
    const groqKey = env('GROQ_API_KEY');
    if (groqKey) {
        return {
            provider: 'groq',
            url: GROQ_URL,
            key: groqKey,
            model: (kind === 'chat' && env('GROQ_CHAT_MODEL')) || env('GROQ_MODEL') || 'openai/gpt-oss-20b',
        };
    }
    return null;
}

/** Provider-specific request fields on top of the shared OpenAI-style body. */
export function providerBody(llm, body, { maxTokens = 2048 } = {}) {
    if (llm.provider === 'gemini') {
        // Gemini's OpenAI layer uses max_tokens; "none" turns off Flash thinking so
        // the whole budget goes to the answer.
        return { ...body, model: llm.model, max_tokens: maxTokens, reasoning_effort: 'none' };
    }
    return { ...body, model: llm.model, max_completion_tokens: maxTokens };
}
