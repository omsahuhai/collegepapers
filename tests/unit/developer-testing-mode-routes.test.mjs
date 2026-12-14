import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createTestingCookie, verifyTestingCookie, TESTING_COOKIE, TESTING_TTL } from '../../lib/analytics/testing-mode.js';

// Execute the actual route bodies with only their service boundaries replaced.
// No Next server, database, Auth provider or production credentials are involved.
const NextResponse = {
  json(body, init = {}) {
    const response = Response.json(body, init);
    response.cookieWrites = [];
    response.cookies = { set: (...args) => response.cookieWrites.push(args) };
    return response;
  },
};
function route(file, services) {
  const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace(/^export /gm, '');
  return new Function(...Object.keys(services), source + '\nreturn POST;')(...Object.values(services));
}
function request({ cookie = '', body = { enabled: true } } = {}) {
  const req = new Request('https://www.example.test/api/action', {
    method: 'POST', headers: { origin: 'https://www.example.test', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  req.cookies = { get: (name) => name === TESTING_COOKIE && cookie ? { value: cookie } : undefined };
  return req;
}
function accountRoute({ sameOrigin = true, authError = null } = {}) {
  const calls = [];
  const POST = route('../../app/api/admin/account/testing-mode/route.js', {
    NextResponse, isSameOriginRequest: () => sameOrigin,
    requireApiAdminSession: async (_request, options) => { calls.push(options); return { error: authError }; },
    createTestingCookie, TESTING_COOKIE, TESTING_TTL,
  });
  return { POST, calls };
}
async function withSecret(value, run) {
  const old = process.env.TESTING_MODE_SIGNING_SECRET;
  if (value === undefined) delete process.env.TESTING_MODE_SIGNING_SECRET;
  else process.env.TESTING_MODE_SIGNING_SECRET = value;
  try { return await run(); } finally {
    if (old === undefined) delete process.env.TESTING_MODE_SIGNING_SECRET;
    else process.env.TESTING_MODE_SIGNING_SECRET = old;
  }
}

test('testing mode rejects CSRF before checking admin session', async () => {
  const { POST, calls } = accountRoute({ sameOrigin: false });
  assert.equal((await POST(request())).status, 403);
  assert.deepEqual(calls, []);
});

test('testing mode requires fresh super-admin authorization before cookie issuance', async () => {
  const denial = NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { POST, calls } = accountRoute({ authError: denial });
  const result = await POST(request());
  assert.equal(result.status, 401);
  assert.deepEqual(calls, [{ allowedRoles: ['super_admin'], fresh: true }]);
  assert.deepEqual(result.cookieWrites, []);
});

test('testing mode rejects invalid settings and fails closed without signing configuration', async () => {
  const { POST } = accountRoute();
  assert.equal((await POST(request({ body: { enabled: 'yes' } }))).status, 400);
  await withSecret(undefined, async () => {
    const result = await POST(request());
    assert.equal(result.status, 503);
    assert.deepEqual(result.cookieWrites, []);
  });
});

test('testing mode issues a secure expiring host-only cookie and can clear it', async () => {
  await withSecret('isolated-route-test-signing-secret', async () => {
    const { POST } = accountRoute();
    const result = await POST(request());
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(result.cookieWrites.length, 1);
    const [name, value, options] = result.cookieWrites[0];
    assert.equal(name, '__Host-cp_testing');
    assert.equal(verifyTestingCookie(value, process.env.TESTING_MODE_SIGNING_SECRET, 'www.example.test'), true);
    assert.equal(verifyTestingCookie(value, process.env.TESTING_MODE_SIGNING_SECRET, 'dev.example.test'), false);
    assert.deepEqual(options, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: TESTING_TTL });
    const disabled = await POST(request({ body: { enabled: false } }));
    assert.deepEqual(disabled.cookieWrites[0], [TESTING_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 }]);
  });
});

test('valid testing cookie suppresses analytics before attribution, counters or service writes', async () => {
  await withSecret('isolated-analytics-route-secret', async () => {
    let identityReads = 0;
    let ipReads = 0;
    let ingests = 0;
    const POST = route('../../app/api/analytics/events/route.js', {
      NextResponse, TESTING_COOKIE, verifyTestingCookie, VISITOR_COOKIE_NAME: 'visitor-fixture',
      getClientIp: () => { ipReads += 1; return 'fixture-ip'; },
      ingestAnalyticsEventBatch: async () => { ingests += 1; return { body: { ok: true }, status: 202 }; },
    });
    const cookie = createTestingCookie(process.env.TESTING_MODE_SIGNING_SECRET, 'www.example.test');
    const req = request({ cookie, body: { events: [{ name: 'paper_download' }] } });
    req.cookies = { get: (name) => {
      if (name === TESTING_COOKIE) return { value: cookie };
      identityReads += 1; return { value: 'fixture-visitor' };
    } };
    const result = await POST(req);
    assert.equal(result.status, 202);
    assert.deepEqual(await result.json(), { ok: true, accepted: 0 });
    assert.equal(result.cookieWrites.length, 0);
    assert.deepEqual([identityReads, ipReads, ingests], [0, 0, 0]);
    // Analytics requires no admin session, so the signed cookie still works
    // when the browser has logged out and sends no admin authorization.
    assert.equal(req.headers.has('authorization'), false);
  });
});

test('forged, expired, wrong-host and absent testing cookies retain normal analytics ingestion', async () => {
  await withSecret('isolated-analytics-route-secret', async () => {
    let ingests = 0;
    const POST = route('../../app/api/analytics/events/route.js', {
      NextResponse, TESTING_COOKIE, verifyTestingCookie, VISITOR_COOKIE_NAME: 'visitor-fixture',
      getClientIp: () => 'fixture-ip',
      ingestAnalyticsEventBatch: async () => { ingests += 1; return { body: { ok: true, accepted: 1 }, status: 202 }; },
    });
    const valid = createTestingCookie(process.env.TESTING_MODE_SIGNING_SECRET, 'www.example.test');
    for (const cookie of ['', valid + 'x', createTestingCookie(process.env.TESTING_MODE_SIGNING_SECRET, 'dev.example.test'), createTestingCookie(process.env.TESTING_MODE_SIGNING_SECRET, 'www.example.test', Date.now() - TESTING_TTL * 1000 - 1000)]) {
      const result = await POST(request({ cookie, body: { events: [] } }));
      assert.equal(result.status, 202);
      assert.deepEqual(await result.json(), { ok: true, accepted: 1 });
    }
    assert.equal(ingests, 4);
  });
});
