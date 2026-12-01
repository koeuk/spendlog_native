import { supabase } from '@/backend/lib/supabase';
import { requireUserId } from '@/backend/lib/authUser';
import { activityService } from './activity';
import { localized } from '@/backend/lib/i18n';

let cachedNoteTypes = null;
let inFlightNoteTypesPromise = null;
let lastFetchedNoteTypes = 0;
let noteTypesUserId;
let noteTypesCacheGeneration = 0;
const CACHE_TTL_MS = 60 * 1000;

export const notesService = {
    /**
     * Retrieve note types available to current user:
     * System default note types (user_id is null) + user custom note types.
     */
    async listNoteTypes({ force = false } = {}) {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const userId = session?.user?.id || null;
        if (noteTypesUserId !== userId) {
            this.invalidateNoteTypesCache();
            noteTypesUserId = userId;
        }

        if (!force && cachedNoteTypes && Date.now() - lastFetchedNoteTypes < CACHE_TTL_MS) {
            return cachedNoteTypes;
        }

        if (inFlightNoteTypesPromise) {
            return inFlightNoteTypesPromise;
        }

        const generation = noteTypesCacheGeneration;
        inFlightNoteTypesPromise = (async () => {
            try {
                let query = supabase
                    .from('note_types')
                    .select('id, user_id, name, color, icon, created_at')
                    .order('created_at', { ascending: true });

                if (userId) {
                    query = query.or(`user_id.is.null,user_id.eq.${userId}`);
                } else {
                    query = query.is('user_id', null);
                }

                const { data, error } = await query;
                if (error) throw error;

                const types = (data || []).map((t) => ({
                    ...t,
                    uuid: t.id,
                    is_custom: Boolean(t.user_id),
                }));
                if (generation === noteTypesCacheGeneration) {
                    cachedNoteTypes = types;
                    lastFetchedNoteTypes = Date.now();
                }
                return types;
            } finally {
                if (generation === noteTypesCacheGeneration) inFlightNoteTypesPromise = null;
            }
        })();

        return inFlightNoteTypesPromise;
    },

    invalidateNoteTypesCache() {
        noteTypesCacheGeneration++;
        cachedNoteTypes = null;
        inFlightNoteTypesPromise = null;
        lastFetchedNoteTypes = 0;
    },

    async getNoteTypeById(id) {
        if (!id) return null;
        const types = await this.listNoteTypes();
        return types.find((t) => t.id === id || t.uuid === id) || null;
    },

    async createNoteType({ name, color = 'slate', icon = 'file-text' }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const nameJson = typeof name === 'object' && name !== null ? name : { en: name, km: name };

        const { data, error } = await supabase
            .from('note_types')
            .insert({
                user_id: user.id,
                name: nameJson,
                color,
                icon,
            })
            .select()
            .single();

        if (error) throw error;
        this.invalidateNoteTypesCache();

        activityService.log({
            action: 'created',
            subject_type: 'note_type',
            subject_id: data.id,
            subject_label: localized(data.name),
        }).catch(() => {});

        return data;
    },

    async updateNoteType(id, { name, color, icon }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const updates = { updated_at: new Date().toISOString() };
        if (name !== undefined) {
            updates.name = typeof name === 'object' && name !== null ? name : { en: name, km: name };
        }
        if (color !== undefined) updates.color = color;
        if (icon !== undefined) updates.icon = icon;

        const { data, error } = await supabase
            .from('note_types')
            .update(updates)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        this.invalidateNoteTypesCache();

        activityService.log({
            action: 'updated',
            subject_type: 'note_type',
            subject_id: data.id,
            subject_label: localized(data.name),
        }).catch(() => {});

        return data;
    },

    async deleteNoteType(id) {
        const { data: type } = await supabase
            .from('note_types')
            .select('id, name')
            .eq('id', id)
            .single();

        const { error } = await supabase
            .from('note_types')
            .delete()
            .eq('id', id);

        if (error) throw error;
        this.invalidateNoteTypesCache();

        if (type) {
            activityService.log({
                action: 'deleted',
                subject_type: 'note_type',
                subject_id: id,
                subject_label: localized(type.name),
            }).catch(() => {});
        }

        return true;
    },

    /**
     * List notes with optional filtering by search, noteTypeId, date, or date range.
     */
    async listNotes({
        search = '',
        noteTypeId = '',
        date = '',
        startDate = '',
        endDate = '',
        page = 1,
        perPage = 25,
    } = {}) {
        const userId = await requireUserId();

        let query = supabase
            .from('notes')
            .select(
                `
                id,
                title,
                content,
                occurred_at,
                occurred_time,
                created_at,
                updated_at,
                note_type:note_types (
                    id,
                    name,
                    color,
                    icon
                )
            `,
                { count: 'exact' }
            )
            .eq('user_id', userId);

        if (noteTypeId) {
            query = query.eq('note_type_id', noteTypeId);
        }

        if (date) {
            query = query.eq('occurred_at', date);
        } else {
            if (startDate) query = query.gte('occurred_at', startDate);
            if (endDate) query = query.lte('occurred_at', endDate);
        }

        if (search && search.trim()) {
            const term = `%${search.trim()}%`;
            query = query.or(`title.ilike.${term},content.ilike.${term}`);
        }

        // Order: occurred_at desc, then occurred_time desc (nulls last), then created_at desc
        query = query
            .order('occurred_at', { ascending: false })
            .order('occurred_time', { ascending: false, nullsFirst: false })
            .order('created_at', { ascending: false });

        const from = (page - 1) * perPage;
        const to = from + perPage - 1;
        query = query.range(from, to);

        const { data, count, error } = await query;
        if (error) throw error;

        const total = count ?? data?.length ?? 0;
        const lastPage = Math.max(1, Math.ceil(total / perPage));

        const notes = (data || []).map((n) => ({
            id: n.id,
            uuid: n.id,
            title: n.title,
            content: n.content,
            occurred_at: n.occurred_at,
            occurred_time: n.occurred_time,
            created_at: n.created_at,
            updated_at: n.updated_at,
            note_type: n.note_type ? {
                id: n.note_type.id,
                uuid: n.note_type.id,
                name: n.note_type.name,
                color: n.note_type.color,
                icon: n.note_type.icon,
            } : null,
        }));

        return {
            notes,
            pagination: {
                total,
                per_page: perPage,
                current_page: page,
                last_page: lastPage,
                from: total > 0 ? from + 1 : 0,
                to: Math.min(to + 1, total),
            },
        };
    },

    async getNoteById(id) {
        if (!id) return null;
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const { data, error } = await supabase
            .from('notes')
            .select(`
                id,
                title,
                content,
                occurred_at,
                occurred_time,
                note_type_id,
                created_at,
                updated_at,
                note_type:note_types (
                    id,
                    name,
                    color,
                    icon
                )
            `)
            .eq('id', id)
            .single();

        if (error) throw error;
        if (!data) return null;

        return {
            id: data.id,
            uuid: data.id,
            title: data.title,
            content: data.content,
            occurred_at: data.occurred_at,
            occurred_time: data.occurred_time,
            note_type_id: data.note_type_id,
            created_at: data.created_at,
            updated_at: data.updated_at,
            note_type: data.note_type ? {
                id: data.note_type.id,
                uuid: data.note_type.id,
                name: data.note_type.name,
                color: data.note_type.color,
                icon: data.note_type.icon,
            } : null,
        };
    },

    async createNote({ title, content = '', note_type_id = null, occurred_at = null, occurred_time = null }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const todayStr = new Date().toISOString().split('T')[0];

        const { data, error } = await supabase
            .from('notes')
            .insert({
                user_id: user.id,
                title: title.trim(),
                content: content ? content.trim() : null,
                note_type_id: note_type_id || null,
                occurred_at: occurred_at || todayStr,
                occurred_time: occurred_time || null,
            })
            .select(`
                id,
                title,
                content,
                occurred_at,
                occurred_time,
                note_type_id,
                created_at,
                updated_at,
                note_type:note_types (
                    id,
                    name,
                    color,
                    icon
                )
            `)
            .single();

        if (error) throw error;

        activityService.log({
            action: 'created',
            subject_type: 'note',
            subject_id: data.id,
            subject_label: data.title,
        }).catch(() => {});

        return data;
    },

    async updateNote(id, { title, content, note_type_id, occurred_at, occurred_time }) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        const updates = {
            updated_at: new Date().toISOString(),
        };

        if (title !== undefined) updates.title = title.trim();
        if (content !== undefined) updates.content = content ? content.trim() : null;
        if (note_type_id !== undefined) updates.note_type_id = note_type_id || null;
        if (occurred_at !== undefined) updates.occurred_at = occurred_at;
        if (occurred_time !== undefined) updates.occurred_time = occurred_time || null;

        const { data, error } = await supabase
            .from('notes')
            .update(updates)
            .eq('id', id)
            .select(`
                id,
                title,
                content,
                occurred_at,
                occurred_time,
                note_type_id,
                created_at,
                updated_at,
                note_type:note_types (
                    id,
                    name,
                    color,
                    icon
                )
            `)
            .single();

        if (error) throw error;

        activityService.log({
            action: 'updated',
            subject_type: 'note',
            subject_id: data.id,
            subject_label: data.title,
        }).catch(() => {});

        return data;
    },

    async deleteNote(id) {
        const { data: note } = await supabase
            .from('notes')
            .select('id, title')
            .eq('id', id)
            .single();

        const { error } = await supabase
            .from('notes')
            .delete()
            .eq('id', id);

        if (error) throw error;

        if (note) {
            activityService.log({
                action: 'deleted',
                subject_type: 'note',
                subject_id: id,
                subject_label: note.title,
            }).catch(() => {});
        }

        return true;
    },
};
