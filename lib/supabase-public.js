import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getPublicSupabaseConfig } from './supabase-public-config.js';

const { url: supabaseUrl, anonKey: supabaseAnonKey } = getPublicSupabaseConfig();

// Public read client. Requests execute under Postgres RLS as the 'anon' role.
// Let each route segment's `revalidate` / `dynamic` export govern fetch caching (ISR vs force-dynamic).
export const supabasePublic = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
