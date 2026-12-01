import { supabase } from '@/backend/lib/supabase';

export const expenseDraftService = {
    async parse({ text, timeZone, currency }) {
        const { data, error } = await supabase.functions.invoke('expense-draft', {
            body: { text, timeZone, currency },
        });
        if (error) {
            let code = 'unavailable';
            try {
                code = (await error.context?.json())?.code || code;
            } catch { /* Network and gateway errors may not have a JSON body. */ }
            if (error.context?.status === 401) code = 'unauthorized';
            const failure = new Error(code);
            failure.code = code;
            throw failure;
        }
        if (!data?.draft) {
            const failure = new Error('invalid_response');
            failure.code = 'invalid_response';
            throw failure;
        }
        return data.draft;
    },
};
