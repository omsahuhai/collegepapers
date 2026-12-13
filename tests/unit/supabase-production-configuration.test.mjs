import test from 'node:test';
import assert from 'node:assert/strict';
import { getPublicSupabaseConfig } from '../../lib/supabase-public-config.js';
import {
  signVerifiedAdminSessionCookie,
  verifySignedAdminSessionCookie,
} from '../../lib/admin/session-cache.js';

const keys = [
  'VERCEL_ENV',
  'NEXT_PUBLIC_COLLEGEPAPERS_ENV',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_V2_SUPABASE_URL',
  'NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_JWT_SECRET',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'AI_WORKER_SECRET',
  'V2_SUPABASE_SECRET_KEY',
];

async function withEnv(values, run) {
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    Object.assign(process.env, values);
    await run();
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('production uses only dedicated V2 public configuration', async () => {
  await withEnv({
    VERCEL_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://other.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'other-key',
    NEXT_PUBLIC_V2_SUPABASE_URL: 'https://v2.supabase.co',
    NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY: 'v2-key',
  }, () => {
    assert.deepEqual(getPublicSupabaseConfig(), {
      url: 'https://v2.supabase.co',
      anonKey: 'v2-key',
    });
    delete process.env.NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY;
    assert.throws(() => getPublicSupabaseConfig(), /Missing public Supabase/);
    process.env.NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY = 'v2-key';
    delete process.env.NEXT_PUBLIC_V2_SUPABASE_URL;
    assert.throws(() => getPublicSupabaseConfig(), /Missing public Supabase/);
  });
});

test('preview retains existing public configuration and anon fallback', async () => {
  await withEnv({
    VERCEL_ENV: 'preview',
    NEXT_PUBLIC_SUPABASE_URL: 'https://preview.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'preview-anon',
    NEXT_PUBLIC_V2_SUPABASE_URL: 'https://v2.supabase.co',
    NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY: 'v2-key',
  }, () => {
    assert.deepEqual(getPublicSupabaseConfig(), {
      url: 'https://preview.supabase.co',
      anonKey: 'preview-anon',
    });
  });
});

test('explicit production marker selects V2 even when Vercel system variables are unavailable', async () => {
  await withEnv({
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://other.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'other-key',
    NEXT_PUBLIC_V2_SUPABASE_URL: 'https://v2.supabase.co',
    NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY: 'v2-key',
  }, () => {
    assert.equal(getPublicSupabaseConfig().url, 'https://v2.supabase.co');
    delete process.env.NEXT_PUBLIC_V2_SUPABASE_URL;
    assert.throws(() => getPublicSupabaseConfig(), /Missing public Supabase/);
  });
});

test('production session cache refuses legacy secrets and uses only the V2 secret', async () => {
  await withEnv({
    VERCEL_ENV: 'production',
    SUPABASE_JWT_SECRET: 'old-jwt-secret',
    SUPABASE_SECRET_KEY: 'old-server-secret',
    SUPABASE_SERVICE_ROLE_KEY: 'old-service-secret',
    AI_WORKER_SECRET: 'old-worker-secret',
  }, async () => {
    const nowMs = 1_700_000_000_000;
    const token = Buffer.from('{}').toString('base64url') + '.' +
      Buffer.from(JSON.stringify({ exp: nowMs / 1000 + 60 })).toString('base64url') + '.sig';
    const session = {
      status: 'authorized',
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'test@example.com',
      role: 'super_admin',
      roles: [{ role: 'super_admin', institution_id: null }],
    };
    assert.equal(await signVerifiedAdminSessionCookie(session, token, { nowMs }), null);
    process.env.V2_SUPABASE_SECRET_KEY = 'v2-server-secret';
    const cookie = await signVerifiedAdminSessionCookie(session, token, { nowMs });
    assert.ok(cookie);
    assert.equal((await verifySignedAdminSessionCookie(cookie, token, { nowMs }))?.userId, session.userId);
    delete process.env.V2_SUPABASE_SECRET_KEY;
    assert.equal(await verifySignedAdminSessionCookie(cookie, token, { nowMs }), null);
  });
});
