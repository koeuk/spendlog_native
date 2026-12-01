import { supabase } from '@/backend/lib/supabase';

export const LENDER_TYPE_LABELS = {
    bank: 'Bank', mfi: 'Microfinance', family: 'Family', friend: 'Friend', colleague: 'Colleague', other: 'Other',
};

const DEFAULT_STYLES = {
    bank: { color: 'blue', icon: 'landmark' }, mfi: { color: 'purple', icon: 'landmark' },
    family: { color: 'amber', icon: 'house' }, friend: { color: 'teal', icon: 'users' },
    colleague: { color: 'indigo', icon: 'briefcase' }, other: { color: 'slate', icon: 'circle-dashed' },
};
export function lenderTypeStyle(type, types = []) {
    const saved = types.find(item => item.value === type);
    const fallback = Object.hasOwn(DEFAULT_STYLES, type) ? DEFAULT_STYLES[type] : DEFAULT_STYLES.other;
    return { color: saved?.color || fallback.color, icon: saved && Object.hasOwn(saved, 'icon') ? saved.icon : fallback.icon };
}

export function lenderTypeLabel(type, types = []) {
    const saved = types.find(item => item.value === type);
    if (saved) return saved.label;
    return Object.hasOwn(LENDER_TYPE_LABELS, type) ? LENDER_TYPE_LABELS[type] : (type || 'Other');
}

function isMissingLenderTypes(error) {
    return ['PGRST205', '42P01'].includes(error?.code)
        && /\blender_types\b/.test(error.message || '');
}

export const lenderTypesService = {
    async list({ includeDeleted = false } = {}) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');
        const { data, error } = await supabase.from('lender_types')
            .select('*').eq('user_id', user.id).order('name');
        // Custom types are optional. Keep borrowing pages and built-in type
        // pickers usable on databases awaiting the lender-types migration.
        if (error && !isMissingLenderTypes(error)) throw error;
        let defaults = [];
        if (!error) {
            const result = await supabase.from('lender_type_defaults')
                .select('*').eq('user_id', user.id);
            if (result.error && !(['PGRST205', '42P01'].includes(result.error.code)
                && /\blender_type_defaults\b/.test(result.error.message || ''))) throw result.error;
            defaults = result.data || [];
        }
        return [
            ...Object.entries(LENDER_TYPE_LABELS).map(([value, label]) => {
                const saved = defaults.find(item => item.type === value);
                return { id: value, value, label: saved?.name || label, default: true, deleted: saved?.deleted || false,
                    color: saved?.color || DEFAULT_STYLES[value].color, icon: saved && Object.hasOwn(saved, 'icon') ? saved.icon : DEFAULT_STYLES[value].icon };
            }).filter(type => includeDeleted || !type.deleted),
            ...(!error ? data || [] : []).map(type => ({ id: type.id, value: type.name, label: type.name,
                ...(Object.hasOwn(type, 'color') ? { color: type.color, icon: type.icon } : {}) })),
        ];
    },

    async delete(id) {
        if (!id) throw new Error('Select a lender type.');
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');
        if (Object.hasOwn(LENDER_TYPE_LABELS, id)) {
            const { error } = await supabase.rpc('manage_lender_type_default', { p_type: id, p_name: null, p_deleted: true });
            if (error) throw error;
            return;
        }
        const { error } = await supabase.from('lender_types').delete()
            .eq('id', id).eq('user_id', user.id).select('id').single();
        if (error) throw error;
    },

    async update(id, name, style = null) {
        if (!id) throw new Error('Select a lender type.');
        const trimmed = String(name || '').trim();
        if (!trimmed || trimmed.length > 80) throw new Error('Enter a lender type name between 1 and 80 characters.');
        if (!Object.hasOwn(LENDER_TYPE_LABELS, id) && [...Object.keys(LENDER_TYPE_LABELS), ...Object.values(LENDER_TYPE_LABELS)]
            .some(value => value.toLowerCase() === trimmed.toLowerCase())) throw new Error('This lender type already exists.');
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');
        if (Object.hasOwn(LENDER_TYPE_LABELS, id)) {
            const { error } = await supabase.rpc('manage_lender_type_default', { p_type: id, p_name: trimmed, p_deleted: false,
                ...(style ? { p_color: style.color, p_icon: style.icon } : {}) });
            if (error) throw error;
            return { id, value: id, label: trimmed, default: true, ...(style || {}) };
        }
        const { data, error } = await supabase.from('lender_types').update({ name: trimmed, ...(style ? { color: style.color, icon: style.icon } : {}) })
            .eq('id', id).eq('user_id', user.id).select('id, name').single();
        if (error?.code === '23505') throw new Error('This lender type already exists.');
        if (error) throw error;
        return { id: data.id, value: data.name, label: data.name, ...(style || {}) };
    },

    async create(name, style = null) {
        const trimmed = String(name || '').trim();
        if (!trimmed || trimmed.length > 80) throw new Error('Enter a lender type name between 1 and 80 characters.');
        const reserved = [...Object.keys(LENDER_TYPE_LABELS), ...Object.values(LENDER_TYPE_LABELS)];
        if (reserved.some(value => value.toLowerCase() === trimmed.toLowerCase())) {
            throw new Error('This lender type already exists.');
        }
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');
        const { data, error } = await supabase.from('lender_types')
            .insert({ user_id: user.id, name: trimmed, ...(style ? { color: style.color, icon: style.icon } : {}) }).select('id, name').single();
        if (error?.code === '23505') throw new Error('This lender type already exists.');
        if (isMissingLenderTypes(error)) {
            throw new Error('Custom lender types are currently unavailable. Please contact your administrator.', { cause: error });
        }
        if (error) throw error;
        return { value: data.name, label: data.name, ...(style || {}) };
    },
};
