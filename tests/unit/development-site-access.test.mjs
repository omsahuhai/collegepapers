import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVELOPMENT_ACCESS_HEADER,
  developmentAccessGate,
  developmentRequestHeaders,
  protectDevelopmentResponse,
} from '../../lib/development-access.mjs';

const password = 'isolated-test-password-at-least-32-characters';
const development = { VERCEL_ENV: 'preview', DEV_ACCESS_PASSWORD: password };
const request = (path, credentials) => new Request(`https://dev.example.test${path}`, {
  headers: credentials ? { authorization: `Basic ${btoa(credentials)}` } : {},
});

test('production requests pass without configuration or response changes', async () => {
  assert.equal(await developmentAccessGate(request('/'), { VERCEL_ENV: 'production' }), null);
});

test('all development surfaces require authentication before application code', async () => {
  for (const path of ['/', '/admin', '/api/papers', '/_next/static/chunk.js', '/logo.png', '/robots.txt']) {
    const response = await developmentAccessGate(request(path), development);
    assert.equal(response.status, 401, path);
    assert.match(response.headers.get('www-authenticate'), /^Basic /);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});

test('missing or short secrets fail closed even with a production selector on Preview', async () => {
  for (const value of [undefined, 'short']) {
    const response = await developmentAccessGate(request('/'), {
      VERCEL_ENV: 'preview', NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'production', DEV_ACCESS_PASSWORD: value,
    });
    assert.equal(response.status, 503);
  }
});

test('explicit development deployments require the gate outside Vercel', async () => {
  assert.equal((await developmentAccessGate(request('/'), {
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'development', DEV_ACCESS_PASSWORD: password,
  })).status, 401);
});

test('local next dev loopback requests bypass the gate while hosted/forwarded preview requests remain protected', async () => {
  const localEnv = {
    NODE_ENV: 'development',
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'development',
    DEV_ACCESS_PASSWORD: password,
  };
  for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
    assert.equal(await developmentAccessGate(new Request(`${origin}/`), localEnv), null);
  }
  assert.equal(
    await developmentAccessGate(new Request('http://localhost:3000/', {
      headers: { 'x-forwarded-host': 'localhost:3000' },
    }), localEnv),
    null
  );
  assert.equal(
    (await developmentAccessGate(new Request('http://192.168.1.20:3000/'), localEnv)).status,
    401
  );
  assert.equal(
    (await developmentAccessGate(new Request('http://localhost:3000/', {
      headers: { 'x-forwarded-host': 'dev.collegepapers.site' },
    }), localEnv)).status,
    401
  );
  assert.equal(
    (await developmentAccessGate(new Request('http://localhost:3000/'), {
      ...localEnv,
      VERCEL_ENV: 'preview',
    })).status,
    401
  );
  assert.equal(
    (await developmentAccessGate(new Request('http://localhost:3000/'), {
      ...localEnv,
      VERCEL: '1',
    })).status,
    401
  );
});

test('only the configured username and exact password pass', async () => {
  for (const credentials of [`student:${password}`, 'developer:wrong', `developer:${password}extra`]) {
    assert.equal((await developmentAccessGate(request('/', credentials), development)).status, 401);
  }
  assert.equal(await developmentAccessGate(request('/', `developer:${password}`), development), null);
});

test('authenticated robots prohibit crawling and authenticated responses prohibit caching', async () => {
  const response = await developmentAccessGate(request('/robots.txt', `developer:${password}`), development);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'User-agent: *\nDisallow: /\n');
  const forwarded = protectDevelopmentResponse(new Response('asset'));
  assert.equal(forwarded.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(forwarded.headers.get('cache-control'), 'private, no-store');
});

test('verified browser Basic credentials are removed while session cookies and CSRF headers survive', async () => {
  const browserRequest = new Request('https://dev.example.test/api/admin/dashboard', {
    headers: {
      authorization: `Basic ${btoa(`developer:${password}`)}`,
      cookie: 'cp_admin_access_token=fixture-session',
      origin: 'https://dev.example.test',
      'x-csrf-token': 'fixture-csrf',
    },
  });
  assert.equal(await developmentAccessGate(browserRequest, development), null);
  const forwarded = developmentRequestHeaders(browserRequest, development);
  assert.equal(forwarded.get('authorization'), null);
  assert.equal(forwarded.get('cookie'), 'cp_admin_access_token=fixture-session');
  assert.equal(forwarded.get('origin'), 'https://dev.example.test');
  assert.equal(forwarded.get('x-csrf-token'), 'fixture-csrf');
  assert.match(browserRequest.headers.get('authorization'), /^Basic /, 'The incoming request is not mutated');
});

test('integration clients require the exact separate development credential and retain Bearer authorization', async () => {
  for (const value of ['', 'wrong', password + 'extra']) {
    const denied = new Request('https://dev.example.test/api/upload/intent', {
      headers: { authorization: 'Bearer fixture-admin-token', [DEVELOPMENT_ACCESS_HEADER]: value },
    });
    assert.equal((await developmentAccessGate(denied, development)).status, 401);
  }
  const allowed = new Request('https://dev.example.test/api/upload/intent', {
    headers: { authorization: 'Bearer fixture-admin-token', [DEVELOPMENT_ACCESS_HEADER]: password },
  });
  assert.equal(await developmentAccessGate(allowed, development), null);
  const forwarded = developmentRequestHeaders(allowed, development);
  assert.equal(forwarded.get('authorization'), 'Bearer fixture-admin-token');
  assert.equal(forwarded.get(DEVELOPMENT_ACCESS_HEADER), null);
});

test('production forwarding preserves the existing request authentication headers', () => {
  const incoming = new Request('https://www.example.test/', {
    headers: { authorization: 'Basic existing-application-header', [DEVELOPMENT_ACCESS_HEADER]: 'existing-header' },
  });
  const forwarded = developmentRequestHeaders(incoming, { VERCEL_ENV: 'production' });
  assert.equal(forwarded.get('authorization'), incoming.headers.get('authorization'));
  assert.equal(forwarded.get(DEVELOPMENT_ACCESS_HEADER), 'existing-header');
});
