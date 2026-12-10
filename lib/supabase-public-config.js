// Keep these references explicit so Next.js can embed public values at build time.
export function isProductionEnvironment() {
  return process.env.VERCEL_ENV === 'production' ||
    process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV === 'production';
}

export function getPublicSupabaseUrl() {
  const production = isProductionEnvironment();
  return production
    ? process.env.NEXT_PUBLIC_V2_SUPABASE_URL
    : process.env.NEXT_PUBLIC_SUPABASE_URL;
}

export function getPublicSupabaseConfig() {
  const production = isProductionEnvironment();
  const url = getPublicSupabaseUrl();
  const anonKey = production
    ? process.env.NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY
    : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error('Missing public Supabase configuration for this environment.');
  }
  return { url, anonKey };
}
