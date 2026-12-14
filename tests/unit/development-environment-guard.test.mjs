import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { deriveSupabaseRef, validateSupabaseRef, assertDevEnv } from '../../scripts/assert-dev-env.mjs';

const dev = 'abcdefghijklmnopqrst';
const live = 'inwwoxirmmmhtjpdeflm';
const legacy = 'osdqszlyyhetdnlargrn';
const cli = fileURLToPath(new URL('../../scripts/assert-dev-env.mjs', import.meta.url));

function runCli(files, env = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-guard-cli-'));
  try {
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(root, name), content);
    const result = spawnSync(process.execPath, [cli], {
      cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, ...env }, timeout: 10000,
    });
    assert.ifError(result.error);
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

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

test('CLI loads only guard settings from local files without displaying unrelated secrets', () => {
  const result = runCli({ '.env': `NEXT_PUBLIC_SUPABASE_URL="https://${dev}.supabase.co"\nCOLLEGEPAPERS_DEV_SUPABASE_REF='${dev}'\nSUPABASE_SECRET_KEY=fixture-secret-never-display\n` });
  assert.equal(result.status, 0);
  assert.match(result.output, /Verified development Supabase project ref/);
  assert.equal(result.output.includes('fixture-secret-never-display'), false);
});

test('CLI falls back to .env.local while preserving existing .env precedence', () => {
  const fallback = runCli({
    '.env': `NEXT_PUBLIC_SUPABASE_URL=https://${dev}.supabase.co\n`,
    '.env.local': `COLLEGEPAPERS_DEV_SUPABASE_REF=${dev}\n`,
  });
  assert.equal(fallback.status, 0);
  const priority = runCli({
    '.env': `NEXT_PUBLIC_SUPABASE_URL=https://${dev}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${dev}\n`,
    '.env.local': `NEXT_PUBLIC_SUPABASE_URL=https://${live}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${live}\n`,
  });
  assert.equal(priority.status, 0);
});

test('CLI refuses both protected projects even when local expected-ref matches', () => {
  for (const ref of [live, legacy]) {
    const result = runCli({ '.env': `NEXT_PUBLIC_SUPABASE_URL=https://${ref}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${ref}\n` });
    assert.equal(result.status, 1);
    assert.match(result.output, /Forbidden/);
  }
});

test('CLI reads optional V2 URL conflict from either local file and blocks it', () => {
  const base = `NEXT_PUBLIC_SUPABASE_URL=https://${dev}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${dev}\n`;
  for (const file of ['.env', '.env.local']) {
    const files = { '.env': base };
    files[file] = (files[file] || '') + `NEXT_PUBLIC_V2_SUPABASE_URL=https://${live}.supabase.co\n`;
    const result = runCli(files);
    assert.equal(result.status, 1);
    assert.match(result.output, /Conflicting Supabase URL/);
  }
});

test('runtime guard values override file settings and are never overwritten by the CLI', () => {
  const result = runCli({ '.env': `NEXT_PUBLIC_SUPABASE_URL=https://${live}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${live}\nNEXT_PUBLIC_V2_SUPABASE_URL=https://${live}.supabase.co\n` }, {
    NEXT_PUBLIC_SUPABASE_URL: `https://${dev}.supabase.co`,
    COLLEGEPAPERS_DEV_SUPABASE_REF: dev,
    NEXT_PUBLIC_V2_SUPABASE_URL: `https://${dev}.supabase.co`,
  });
  assert.equal(result.status, 0);
  const blocked = runCli({ '.env': `NEXT_PUBLIC_SUPABASE_URL=https://${dev}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${dev}\n` }, {
    NEXT_PUBLIC_SUPABASE_URL: `https://${legacy}.supabase.co`,
    COLLEGEPAPERS_DEV_SUPABASE_REF: legacy,
  });
  assert.equal(blocked.status, 1);
});

test('library callers still must provide the expected ref explicitly despite local CLI config', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-guard-library-'));
  try {
    fs.writeFileSync(path.join(root, '.env'), `NEXT_PUBLIC_SUPABASE_URL=https://${dev}.supabase.co\nCOLLEGEPAPERS_DEV_SUPABASE_REF=${dev}\n`);
    assert.equal(assertDevEnv({}, root), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
