import 'server-only';
import { supabase } from './supabase.js';

export const FEATURE_FLAGS = Object.freeze({
  previous_year_papers: 'Previous-year Papers',
  ai_paper_intelligence: 'AI Paper Intelligence',
  pass_strategy: 'Pass Strategy',
  ai_student_assistant: 'AI Student Assistant',
  experimental_features: 'Experimental Features',
});

const PREFIX = 'feature_flag.';

export async function readFeatureFlags(keys = Object.keys(FEATURE_FLAGS), { optionalKeys = [] } = {}) {
  if (!Array.isArray(keys) || keys.length === 0 ||
      !Array.isArray(optionalKeys) ||
      optionalKeys.some((key) => !keys.includes(key)) ||
      keys.some((key) => !Object.hasOwn(FEATURE_FLAGS, key))) {
    throw new Error('Invalid feature flag selection');
  }

  const { data, error } = await supabase
    .from('app_settings')
    .select('key,value')
    .in('key', keys.map((key) => PREFIX + key));
  if (error || !Array.isArray(data)) throw new Error('Feature flags unavailable');

  const settings = new Map(data.map((row) => [row.key, row.value]));
  const flags = {};
  for (const key of keys) {
    const value = settings.get(PREFIX + key);
    if (value !== 'true' && value !== 'false') {
      if (optionalKeys.includes(key)) {
        flags[key] = false;
        continue;
      }
      throw new Error('Feature flags unavailable');
    }
    flags[key] = value === 'true';
  }
  return flags;
}

export async function featureGate(keys) {
  try {
    const flags = await readFeatureFlags(keys);
    return keys.every((key) => flags[key]) ? 'enabled' : 'disabled';
  } catch {
    return 'unavailable';
  }
}
