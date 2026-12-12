import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveSupabaseRef, validateSupabaseRef, assertDevEnv } from './assert-dev-env.mjs';

const dev = 'abcdefghijklmnopqrst';
const live = 'inwwoxirmmmhtjpdeflm';
const legacy = 'osdqszlyyhetdnlargrn';

test('only an explicitly configured isolated development project passes', () => {
  assert.equal(validateSupabaseRef(dev, dev).ok, true);
  assert.equal(validateSupabaseRef(dev, '').ok, false);
  for (const ref of [live, legacy]) {
    assert.equal(validateSupabaseRef(ref, ref).ok, false);
    assert.equal(assertDevEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`, COLLEGEPAPERS_DEV_SUPABASE_REF: ref }, '/tmp/nonexistent'), false);
  }
  assert.equal(assertDevEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${dev}.supabase.co`, COLLEGEPAPERS_DEV_SUPABASE_REF: dev }, '/tmp/nonexistent'), true);
  assert.equal(validateSupabaseRef('different', dev).ok, false);
});

test('malformed and noncanonical URLs fail closed', () => {
  for (const url of ['http://abc.supabase.co', 'https://abc.supabase.co.evil.test', 'https://abc.supabase.co/path', 'https://abc.supabase.co:444', '', null]) {
    assert.equal(deriveSupabaseRef(url), null);
  }
});

test('development ref is read after environment files are loaded', () => {
  const previous = process.env.COLLEGEPAPERS_DEV_SUPABASE_REF;
  try {
    process.env.COLLEGEPAPERS_DEV_SUPABASE_REF = dev;
    assert.equal(validateSupabaseRef(dev).ok, true);
    process.env.COLLEGEPAPERS_DEV_SUPABASE_REF = live;
    assert.equal(validateSupabaseRef(live).ok, false);
  } finally {
    if (previous === undefined) delete process.env.COLLEGEPAPERS_DEV_SUPABASE_REF;
    else process.env.COLLEGEPAPERS_DEV_SUPABASE_REF = previous;
  }
});
