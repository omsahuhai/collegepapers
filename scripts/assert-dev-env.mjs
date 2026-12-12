import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROD_REF = 'inwwoxirmmmhtjpdeflm';
export const LEGACY_REF = 'osdqszlyyhetdnlargrn';

export function deriveSupabaseRef(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const hostParts = parsed.hostname.split('.');
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port && parsed.pathname === '/' && !parsed.search && !parsed.hash && hostParts.length === 3 && hostParts[1] === 'supabase' && hostParts[2] === 'co') {
      return hostParts[0];
    }
  } catch {}
  return null;
}

export function readEnvUrlFromFile(filePath) {
  return readEnvSettingFromFile(filePath, 'NEXT_PUBLIC_SUPABASE_URL');
}

function readEnvSettingFromFile(filePath, settingName) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const [key, ...rest] = line.split('=');
      if (key?.trim() === settingName) {
        let val = rest.join('=').trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        return val;
      }
    }
  } catch {}
  return null;
}

function readCliGuardConfig(env = process.env, cwd = process.cwd()) {
  const guardConfig = {};
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'COLLEGEPAPERS_DEV_SUPABASE_REF', 'NEXT_PUBLIC_V2_SUPABASE_URL']) {
    // Keep the existing runtime > .env > .env.local precedence. Do not load
    // provider keys, passwords or any other application settings into the CLI.
    const value = env[key] !== undefined
      ? env[key]
      : readEnvSettingFromFile(path.join(cwd, '.env'), key) ??
        readEnvSettingFromFile(path.join(cwd, '.env.local'), key);
    if (value !== null && value !== undefined) guardConfig[key] = value;
  }
  return guardConfig;
}

export function resolveSupabaseUrl(env = process.env, cwd = process.cwd()) {
  if (env.NEXT_PUBLIC_SUPABASE_URL) {
    return env.NEXT_PUBLIC_SUPABASE_URL;
  }
  const envPath = path.join(cwd, '.env');
  const fromEnv = readEnvUrlFromFile(envPath);
  if (fromEnv) return fromEnv;
  const envLocalPath = path.join(cwd, '.env.local');
  const fromEnvLocal = readEnvUrlFromFile(envLocalPath);
  if (fromEnvLocal) return fromEnvLocal;
  return null;
}

export function validateSupabaseRef(ref, expectedRef = process.env.COLLEGEPAPERS_DEV_SUPABASE_REF || '') {
  if (!ref) {
    return { ok: false, error: 'Supabase project ref could not be determined or is missing.' };
  }
  if (ref === PROD_REF || ref === LEGACY_REF) {
    return { ok: false, error: `Forbidden: Supabase project ref matches production (${PROD_REF}). Access is strictly prohibited.` };
  }
  if (!expectedRef || expectedRef === PROD_REF || expectedRef === LEGACY_REF || ref !== expectedRef) {
    return { ok: false, error: `Invalid project ref "${ref}" or development ref is not configured.` };
  }
  return { ok: true, ref };
}

export function assertDevEnv(env = process.env, cwd = process.cwd()) {
  const url = resolveSupabaseUrl(env, cwd);
  const ref = deriveSupabaseRef(url);
  const productionUrl = env.NEXT_PUBLIC_V2_SUPABASE_URL;
  if (productionUrl && deriveSupabaseRef(productionUrl) !== ref) {
    console.error('[check:env] ERROR: Conflicting Supabase URL configuration.');
    return false;
  }
  const result = validateSupabaseRef(ref, env.COLLEGEPAPERS_DEV_SUPABASE_REF || '');
  if (!result.ok) {
    console.error(`[check:env] ERROR: ${result.error}`);
    return false;
  }
  console.log(`[check:env] OK: Verified development Supabase project ref "${result.ref}".`);
  return true;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const ok = assertDevEnv(readCliGuardConfig());
  if (!ok) {
    process.exit(1);
  }
}
