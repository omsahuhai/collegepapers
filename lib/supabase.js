import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getPublicSupabaseConfig, isProductionEnvironment } from './supabase-public-config.js';

const { url: supabaseUrl } = getPublicSupabaseConfig();
const supabaseSecretKey = isProductionEnvironment()
  ? process.env.V2_SUPABASE_SECRET_KEY
  : process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseSecretKey) {
  throw new Error(
    'Missing Supabase server secret for this environment.'
  );
}

// Server-only client. Never expose the secret key to browser code.
export const supabase = createClient(supabaseUrl, supabaseSecretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (url, options = {}) => fetch(url, { ...options, cache: 'no-store' }),
  },
});
