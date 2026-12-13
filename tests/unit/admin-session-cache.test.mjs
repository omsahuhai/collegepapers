import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {
  clearAllInMemoryAdminSessions,
  getInMemoryAdminSession,
  invalidateInMemoryAdminSessions,
  setInMemoryAdminSession,
  signVerifiedAdminSessionCookie,
  verifySignedAdminSessionCookie,
} from '../../lib/admin/session-cache.js';
import { computeSaltedIpHash, VISITOR_COOKIE_NAME } from '../../lib/ai/visitor-constants.js';

function makeFakeJwt(expSec) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user-1', exp: expSec })).toString('base64url');
  return `${header}.${payload}.fakesig`;
}

test('signVerifiedAdminSessionCookie and verifySignedAdminSessionCookie enforce HMAC, token binding, and 15s TTL', async () => {
  const prevSecret = process.env.SUPABASE_JWT_SECRET;
  process.env.SUPABASE_JWT_SECRET = 'test_103_unit_secret_key_for_hmac_verification';
  try {
    const nowMs = 1_700_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    const token = makeFakeJwt(nowSec + 3600);
    const session = {
      status: 'authorized',
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'admin@example.com',
      role: 'institution_admin',
      institutionId: '22222222-2222-4222-8222-222222222222',
      institution: { id: '22222222-2222-4222-8222-222222222222', code: 'inst', name: 'Inst' },
      mustChangePassword: false,
      roles: [{ role: 'institution_admin', institution_id: '22222222-2222-4222-8222-222222222222', is_active: true }],
    };

    const signed = await signVerifiedAdminSessionCookie(session, token, { nowMs, ttlSeconds: 15 });
    assert.ok(signed && signed.includes('.'));

    // Valid hit within 15s window
    const hit = await verifySignedAdminSessionCookie(signed, token, { nowMs: nowMs + 10_000 });
    assert.equal(hit?.status, 'authorized');
    assert.equal(hit?.userId, session.userId);
    assert.equal(hit?.role, 'institution_admin');
    assert.equal(hit?.institutionId, session.institutionId);
    assert.equal(hit?.fromCache, true);

    // Reject if token changes
    const mismatch = await verifySignedAdminSessionCookie(signed, makeFakeJwt(nowSec + 3600) + 'x', {
      nowMs: nowMs + 1000,
    });
    assert.equal(mismatch, null);

    // Reject if tampered
    const parts = signed.split('.');
    const tampered = `${parts[0]}.${parts[1].slice(0, -1)}${parts[1].endsWith('A') ? 'B' : 'A'}`;
    assert.equal(await verifySignedAdminSessionCookie(tampered, token, { nowMs: nowMs + 1000 }), null);

    // Reject at/after 15s expiration
    assert.equal((await verifySignedAdminSessionCookie(signed, token, { nowMs: nowMs + 14_000 }))?.status, 'authorized');
    assert.equal(await verifySignedAdminSessionCookie(signed, token, { nowMs: nowMs + 15_000 }), null);
    assert.equal(await verifySignedAdminSessionCookie(signed, token, { nowMs: nowMs + 16_000 }), null);
  } finally {
    if (prevSecret === undefined) delete process.env.SUPABASE_JWT_SECRET;
    else process.env.SUPABASE_JWT_SECRET = prevSecret;
  }
});

test('in-memory admin session cache respects TTL and evicts on userId or accessToken', () => {
  clearAllInMemoryAdminSessions();
  const nowMs = 1_700_000_000_000;
  const token = makeFakeJwt(Math.floor(nowMs / 1000) + 3600);
  const sess = { status: 'authorized', userId: 'u-123', role: 'super_admin' };

  setInMemoryAdminSession(token, sess, { nowMs, ttlSeconds: 15 });
  assert.equal(getInMemoryAdminSession(token, nowMs + 5000)?.userId, 'u-123');
  assert.equal(getInMemoryAdminSession(token, nowMs + 16_000), null);

  setInMemoryAdminSession(token, sess, { nowMs, ttlSeconds: 15 });
  invalidateInMemoryAdminSessions({ userId: 'u-123' });
  assert.equal(getInMemoryAdminSession(token, nowMs + 1000), null);
});

test('a late signed-cookie hit does not refresh the in-memory cache', async () => {
  const source = fs.readFileSync(new URL('../../lib/admin/session.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function resolveVerifiedAdminFromToken(');
  const end = source.indexOf('\nexport function primeAdminSessionCache', start);
  assert.ok(start >= 0 && end > start);
  let seeds = 0;
  const context = vm.createContext({
    verifySignedAdminSessionCookie: async () => ({ status: 'authorized', userId: 'test' }),
    setInMemoryAdminSession: () => { seeds += 1; },
  });
  const resolve = vm.runInContext(`${source.slice(start, end)}\nresolveVerifiedAdminFromToken`, context);
  const session = await resolve('test-token', { sessionCacheCookie: 'signed-cookie' });
  assert.equal(session.status, 'authorized');
  assert.equal(seeds, 0);
});

test('fresh admin verification bypasses signed-cookie and in-memory sessions', async () => {
  const source = fs.readFileSync(new URL('../../lib/admin/session.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function resolveVerifiedAdminFromToken(');
  const end = source.indexOf('\nexport function primeAdminSessionCache', start);
  let cookieReads = 0;
  let memoryReads = 0;
  let authReads = 0;
  let roleReads = 0;
  const context = vm.createContext({
    verifySignedAdminSessionCookie: async () => { cookieReads++; return { status: 'authorized' }; },
    getInMemoryAdminSession: () => { memoryReads++; return { status: 'authorized' }; },
    setInMemoryAdminSession: () => {},
    isValidAdminRoleRecord: () => true,
    pickPrimaryRoleRecord: (roles) => roles[0],
    supabase: {
      auth: { getUser: async () => { authReads++; return { data: { user: { id: 'TEST_user' } } }; } },
      from: () => ({ select: () => ({ eq: () => ({ eq: async () => { roleReads++; return { data: [{ role: 'super_admin', institution_id: null, is_active: true }] }; } }) }) }),
    },
  });
  const resolve = vm.runInContext(`${source.slice(start, end)}\nresolveVerifiedAdminFromToken`, context);
  const session = await resolve('TEST_token', { sessionCacheCookie: 'TEST_signed', fresh: true });
  assert.equal(session.role, 'super_admin');
  assert.equal(cookieReads, 0);
  assert.equal(memoryReads, 0);
  assert.equal(authReads, 1);
  assert.equal(roleReads, 1);
});

test('API admin role guard denies non-super-admins on fresh protected requests', async () => {
  const source = fs.readFileSync(new URL('../../lib/admin/session.js', import.meta.url), 'utf8');
  const start = source.indexOf('export async function requireApiAdminSession(');
  const end = source.indexOf('\n/**', start);
  let passedOptions;
  const context = vm.createContext({
    extractApiAuthToken: () => ({ ok: true, token: 'TEST_token', authMethod: 'bearer' }),
    resolveVerifiedAdminFromToken: async (_, options) => {
      passedOptions = options;
      return { status: 'authorized', role: 'institution_admin', userId: 'TEST_user' };
    },
    NextResponse: { json: (body, options) => ({ body, status: options.status }) },
  });
  const requireSession = vm.runInContext(`${source.slice(start, end).replace('export async function', 'async function')}\nrequireApiAdminSession`, context);
  const session = await requireSession({}, { allowedRoles: ['super_admin'], fresh: true });
  assert.equal(session.error.status, 403);
  assert.equal(passedOptions.fresh, true);
});

test('visitor-constants decouples analytics ingest from @google/genai bundle', () => {
  assert.equal(VISITOR_COOKIE_NAME, 'cp_visitor_id');
  assert.equal(typeof computeSaltedIpHash('1.2.3.4', 'salt'), 'string');
  const routeSrc = fs.readFileSync(new URL('../../app/api/analytics/events/route.js', import.meta.url), 'utf8');
  const ingestSrc = fs.readFileSync(new URL('../../lib/analytics/ingest.js', import.meta.url), 'utf8');
  assert.equal(routeSrc.includes('ai/assistant'), false);
  assert.equal(ingestSrc.includes('ai/assistant'), false);
});
