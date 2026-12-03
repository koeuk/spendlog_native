import { supabase } from '@/backend/lib/supabase';

export type HelpPageSlug = 'privacy' | 'about';

export interface HelpPage {
  title: unknown;
  body: unknown;
}

/** Only published content belongs in the reader, including for administrators. */
export async function getHelpPage(slug: HelpPageSlug): Promise<HelpPage | null> {
  const { data, error } = await supabase
    .from('pages')
    .select('title, body')
    .eq('slug', slug)
    .eq('published', true)
    .maybeSingle();
  if (error) throw error;
  return data;
}
