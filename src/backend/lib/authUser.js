import { supabase } from '@/backend/lib/supabase';

// The session supplies the ID for client-side filters; database RLS remains
// responsible for authorization. Avoid a separate Auth HTTP request per widget.
export async function requireUserId() {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!session?.user?.id) throw new Error('Not authenticated');
    return session.user.id;
}
