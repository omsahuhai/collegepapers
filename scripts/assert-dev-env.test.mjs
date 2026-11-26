import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEV_REF,
  PROD_REF,
  deriveSupabaseRef,
  validateSupabaseRef,
  assertDevEnv
} from './assert-dev-env.mjs';

test('deriveSupabaseRef correctly extracts project ref from URL', () => {
  assert.equal(deriveSupabaseRef(`https://${DEV_REF}.supabase.co`), DEV_REF);
  assert.equal(deriveSupabaseRef(`https://${PROD_REF}.supabase.co`), PROD_REF);
  assert.equal(deriveSupabaseRef('https://customproject.supabase.co'), 'customproject');
  assert.equal(deriveSupabaseRef(''), null);
  assert.equal(deriveSupabaseRef(null), null);
  assert.equal(deriveSupabaseRef('https://google.com'), null);
});

test('validateSupabaseRef: dev passes', () => {
  const result = validateSupabaseRef(DEV_REF);
  assert.equal(result.ok, true);
  assert.equal(result.ref, DEV_REF);

  const envResult = assertDevEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${DEV_REF}.supabase.co` }, '/tmp/nonexistent');
  assert.equal(envResult, true);
});

test('validateSupabaseRef: prod fails', () => {
  const result = validateSupabaseRef(PROD_REF);
  assert.equal(result.ok, false);
  assert.match(result.error, /Forbidden: Supabase project ref matches production/);

  const envResult = assertDevEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${PROD_REF}.supabase.co` }, '/tmp/nonexistent');
  assert.equal(envResult, false);
});

test('validateSupabaseRef: unknown fails', () => {
  const result = validateSupabaseRef('unknownxyz123');
  assert.equal(result.ok, false);
  assert.match(result.error, /Invalid project ref "unknownxyz123"/);

  const envResult = assertDevEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://unknownxyz123.supabase.co' }, '/tmp/nonexistent');
  assert.equal(envResult, false);
});

test('validateSupabaseRef: missing fails', () => {
  const result = validateSupabaseRef(null);
  assert.equal(result.ok, false);
  assert.match(result.error, /could not be determined or is missing/);

  const envResult = assertDevEnv({}, '/tmp/nonexistent');
  assert.equal(envResult, false);
});
