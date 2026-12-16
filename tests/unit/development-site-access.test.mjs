import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDevAccessCookie,
  DEV_ACCESS_HTTP_COOKIE,
  DEV_ACCESS_HTTPS_COOKIE,
  DEV_ACCESS_RATE_LIMIT_MAX_FAILURES,
  DEV_ACCESS_TTL_SECONDS,
  DEVELOPMENT_ACCESS_HEADER,
  developmentAccessGate,
  developmentRequestHeaders,
  protectDevelopmentResponse,
  resetDevAccessRateLimiter,
  sanitizeDevRedirectPath,
  verifyDevAccessCookie,
} from '../../lib/development-access.mjs';

const password = 'isolated-test-password-at-least-32-characters';
const signingSecret = 'isolated-signing-secret-at-least-32-characters';
const development = {
  VERCEL_ENV: 'preview',
  DEV_ACCESS_PASSWORD: password,
  DEV_ACCESS_SIGNING_SECRET: signingSecret,
};

function makeRequest(path, { headers = {}, method = 'GET' } = {}) {
  return new Request(`https://dev.example.test${path}`, {
    method,
    headers,
  });
}

test('production requests pass without configuration or response changes', async () => {
  resetDevAccessRateLimiter();
  assert.equal(await developmentAccessGate(makeRequest('/'), { VERCEL_ENV: 'production' }), null);
});

test('missing, short, or reused secrets fail closed with 503 even with a production selector on Preview', async () => {
  resetDevAccessRateLimiter();
  const invalidConfigs = [
    { DEV_ACCESS_PASSWORD: undefined, DEV_ACCESS_SIGNING_SECRET: signingSecret },
    { DEV_ACCESS_PASSWORD: 'short', DEV_ACCESS_SIGNING_SECRET: signingSecret },
    { DEV_ACCESS_PASSWORD: password, DEV_ACCESS_SIGNING_SECRET: undefined },
    { DEV_ACCESS_PASSWORD: password, DEV_ACCESS_SIGNING_SECRET: 'short' },
    { DEV_ACCESS_PASSWORD: password, DEV_ACCESS_SIGNING_SECRET: password },
  ];
  for (const cfg of invalidConfigs) {
    const response = await developmentAccessGate(makeRequest('/'), {
      VERCEL_ENV: 'preview',
      NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'production',
      ...cfg,
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});

test('unauthenticated browser HTML navigations redirect to /dev-access with sanitized next path', async () => {
  resetDevAccessRateLimiter();
  const home = await developmentAccessGate(
    makeRequest('/', { headers: { accept: 'text/html,application/xhtml+xml' } }),
    development
  );
  assert.equal(home.status, 307);
  assert.equal(home.headers.get('location'), 'https://dev.example.test/dev-access');
  assert.equal(home.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(home.headers.get('cache-control'), 'private, no-store');

  const deep = await developmentAccessGate(
    makeRequest('/institutions/prsu/bca?year=2025', {
      headers: { accept: 'text/html' },
    }),
    development
  );
  assert.equal(deep.status, 307);
  assert.equal(
    deep.headers.get('location'),
    'https://dev.example.test/dev-access?next=%2Finstitutions%2Fprsu%2Fbca%3Fyear%3D2025'
  );
});

test('unauthenticated APIs, non-HTML fetches, RSC, sitemaps, and assets fail closed with 401', async () => {
  resetDevAccessRateLimiter();
  const blockedPaths = [
    ['/', {}],
    ['/admin', {}],
    ['/api/papers/list', { accept: 'application/json' }],
    ['/api/download?id=123', { accept: '*/*' }],
    ['/api/admin/dashboard', {}],
    ['/api/analytics/events', {}],
    ['/api/og', {}],
    ['/sitemap.xml', {}],
    ['/sitemap/1.xml', {}],
    ['/_next/data/build-id/index.json', {}],
    ['/_next/image?url=%2Flogo.png&w=256&q=75', {}],
    ['/logo.png', { accept: 'image/webp,*/*' }],
    ['/institutions/prsu', { accept: 'text/html', rsc: '1' }],
    ['/institutions/prsu', { accept: 'text/html', 'next-router-prefetch': '1' }],
    ['/api/dev-access/login', {}],
  ];
  for (const [path, headers] of blockedPaths) {
    const response = await developmentAccessGate(makeRequest(path, { headers }), development);
    assert.equal(response.status, 401, path);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }

  const postHome = await developmentAccessGate(
    makeRequest('/', { method: 'POST', headers: { accept: 'text/html' } }),
    development
  );
  assert.equal(postHome.status, 401);
});

test('gate allowlists only /dev-access, POST /api/dev-access/*, /_next/static/*, and Disallow-all /robots.txt', async () => {
  resetDevAccessRateLimiter();
  assert.equal(await developmentAccessGate(makeRequest('/dev-access', { headers: { accept: 'text/html' } }), development), null);
  assert.equal(await developmentAccessGate(makeRequest('/api/dev-access/login', { method: 'POST' }), development), null);
  assert.equal(await developmentAccessGate(makeRequest('/api/dev-access/logout', { method: 'POST' }), development), null);
  assert.equal(await developmentAccessGate(makeRequest('/_next/static/chunks/app.js'), development), null);

  const traversal = await developmentAccessGate(makeRequest('/_next/static/../server/secret.js'), development);
  assert.equal(traversal.status, 401);

  const robots = await developmentAccessGate(makeRequest('/robots.txt'), development);
  assert.equal(robots.status, 200);
  assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
  assert.equal(robots.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(robots.headers.get('cache-control'), 'private, no-store');
});

test('explicit development deployments require the gate outside Vercel', async () => {
  resetDevAccessRateLimiter();
  const res = await developmentAccessGate(makeRequest('/'), {
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'development',
    DEV_ACCESS_PASSWORD: password,
    DEV_ACCESS_SIGNING_SECRET: signingSecret,
  });
  assert.equal(res.status, 401);
});

test('local next dev loopback requests bypass the gate unless DEV_ACCESS_ENFORCE_LOCAL or preview headers exist', async () => {
  resetDevAccessRateLimiter();
  const localEnv = {
    NODE_ENV: 'development',
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'development',
    DEV_ACCESS_PASSWORD: password,
    DEV_ACCESS_SIGNING_SECRET: signingSecret,
  };
  for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
    assert.equal(await developmentAccessGate(new Request(`${origin}/`), localEnv), null);
  }
  assert.equal(
    (await developmentAccessGate(new Request('http://127.0.0.1:3000/'), {
      ...localEnv,
      DEV_ACCESS_ENFORCE_LOCAL: 'true',
    })).status,
    401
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

test('signed staging cookie unlocks pages and APIs, redirects /dev-access, and rejects tampering/expiry/rotation', async () => {
  resetDevAccessRateLimiter();
  const nowMs = 1700000000000;
  const cookie = await createDevAccessCookie({
    secret: signingSecret,
    password,
    host: 'dev.example.test',
    nowMs,
  });

  // Valid cookie passes all routes
  assert.equal(
    await developmentAccessGate(
      makeRequest('/api/papers/list', {
        headers: { cookie: `${DEV_ACCESS_HTTPS_COOKIE}=${cookie}` },
      }),
      development,
      { nowMs }
    ),
    null
  );

  // Already-unlocked browser visiting /dev-access redirects to sanitized next path
  const redirectUnlocked = await developmentAccessGate(
    makeRequest('/dev-access?next=%2Finstitutions%2Fprsu', {
      headers: { accept: 'text/html', cookie: `${DEV_ACCESS_HTTPS_COOKIE}=${cookie}` },
    }),
    development,
    { nowMs }
  );
  assert.equal(redirectUnlocked.status, 307);
  assert.equal(redirectUnlocked.headers.get('location'), 'https://dev.example.test/institutions/prsu');

  // Non-__Host- cookie name is ignored over HTTPS
  const nonHostCookieRejected = await developmentAccessGate(
    makeRequest('/api/papers/list', {
      headers: { cookie: `${DEV_ACCESS_HTTP_COOKIE}=${cookie}` },
    }),
    development,
    { nowMs }
  );
  assert.equal(nonHostCookieRejected.status, 401);

  // Tampered cookie is rejected and cleared
  const tampered = await developmentAccessGate(
    makeRequest('/api/papers/list', {
      headers: { cookie: `${DEV_ACCESS_HTTPS_COOKIE}=${cookie}x` },
    }),
    development,
    { nowMs }
  );
  assert.equal(tampered.status, 401);
  assert.match(tampered.headers.get('set-cookie') || '', /Max-Age=0/);

  // Wrong host cookie is rejected
  const wrongHost = await createDevAccessCookie({
    secret: signingSecret,
    password,
    host: 'other.example.test',
    nowMs,
  });
  assert.equal(
    await verifyDevAccessCookie({
      value: wrongHost,
      secret: signingSecret,
      password,
      host: 'dev.example.test',
      nowMs,
    }),
    false
  );

  // Expired cookie is rejected
  const expiredRes = await developmentAccessGate(
    makeRequest('/api/papers/list', {
      headers: { cookie: `${DEV_ACCESS_HTTPS_COOKIE}=${cookie}` },
    }),
    development,
    { nowMs: nowMs + DEV_ACCESS_TTL_SECONDS * 1000 }
  );
  assert.equal(expiredRes.status, 401);
  assert.match(expiredRes.headers.get('set-cookie') || '', /Max-Age=0/);

  // Rotated password invalidates existing cookies immediately
  const rotatedEnv = {
    ...development,
    DEV_ACCESS_PASSWORD: 'rotated-new-password-at-least-32-characters',
  };
  const rotatedRes = await developmentAccessGate(
    makeRequest('/api/papers/list', {
      headers: { cookie: `${DEV_ACCESS_HTTPS_COOKIE}=${cookie}` },
    }),
    rotatedEnv,
    { nowMs }
  );
  assert.equal(rotatedRes.status, 401);
});

test('sanitizeDevRedirectPath blocks open redirects and auth loops', () => {
  assert.equal(sanitizeDevRedirectPath('/institutions/prsu?cat=regular'), '/institutions/prsu?cat=regular');
  assert.equal(sanitizeDevRedirectPath('https://evil.example/steal'), '/');
  assert.equal(sanitizeDevRedirectPath('//evil.example/steal'), '/');
  assert.equal(sanitizeDevRedirectPath('/\\evil.example'), '/');
  assert.equal(sanitizeDevRedirectPath('/dev-access?next=/'), '/');
  assert.equal(sanitizeDevRedirectPath('/api/dev-access/login'), '/');
  assert.equal(sanitizeDevRedirectPath('/foo\r\nSet-Cookie: bad=1'), '/');
});

test('header-based CI access enforces rate limiting and preserves Bearer authorization', async () => {
  resetDevAccessRateLimiter();
  for (let i = 0; i < DEV_ACCESS_RATE_LIMIT_MAX_FAILURES - 1; i += 1) {
    const denied = makeRequest('/api/upload/intent', {
      headers: {
        'x-real-ip': '203.0.113.10',
        authorization: 'Bearer fixture-admin-token',
        [DEVELOPMENT_ACCESS_HEADER]: 'wrong-attempt',
      },
    });
    assert.equal((await developmentAccessGate(denied, development)).status, 401);
  }
  const locked = makeRequest('/api/upload/intent', {
    headers: {
      'x-real-ip': '203.0.113.10',
      [DEVELOPMENT_ACCESS_HEADER]: 'wrong-attempt',
    },
  });
  const lockedRes = await developmentAccessGate(locked, development);
  assert.equal(lockedRes.status, 429);
  assert.ok(Number(lockedRes.headers.get('retry-after')) > 0);

  // Different IP can authenticate and reset its own counter
  const allowed = makeRequest('/api/upload/intent', {
    headers: {
      'x-real-ip': '203.0.113.20',
      authorization: 'Bearer fixture-admin-token',
      [DEVELOPMENT_ACCESS_HEADER]: password,
    },
  });
  assert.equal(await developmentAccessGate(allowed, development), null);
});

test('verified staging credentials and cookies are stripped while admin/testing/CSRF cookies survive', async () => {
  resetDevAccessRateLimiter();
  const signedCookie = await createDevAccessCookie({
    secret: signingSecret,
    password,
    host: 'dev.example.test',
  });
  const browserRequest = makeRequest('/api/admin/dashboard', {
    headers: {
      authorization: `Basic ${btoa(`developer:${password}`)}`,
      [DEVELOPMENT_ACCESS_HEADER]: password,
      cookie: `${DEV_ACCESS_HTTPS_COOKIE}=${signedCookie}; cp_admin_access_token=fixture-session; __Host-cp_testing=fixture-testing`,
      origin: 'https://dev.example.test',
      'x-csrf-token': 'fixture-csrf',
    },
  });
  const forwarded = developmentRequestHeaders(browserRequest, development);
  assert.equal(forwarded.get('authorization'), null);
  assert.equal(forwarded.get(DEVELOPMENT_ACCESS_HEADER), null);
  assert.equal(
    forwarded.get('cookie'),
    'cp_admin_access_token=fixture-session; __Host-cp_testing=fixture-testing'
  );
  assert.equal(forwarded.get('origin'), 'https://dev.example.test');
  assert.equal(forwarded.get('x-csrf-token'), 'fixture-csrf');
  assert.match(browserRequest.headers.get('authorization'), /^Basic /);

  const bearerReq = makeRequest('/api/upload/intent', {
    headers: {
      authorization: 'Bearer fixture-admin-token',
      [DEVELOPMENT_ACCESS_HEADER]: password,
    },
  });
  const bearerForwarded = developmentRequestHeaders(bearerReq, development);
  assert.equal(bearerForwarded.get('authorization'), 'Bearer fixture-admin-token');
  assert.equal(bearerForwarded.get(DEVELOPMENT_ACCESS_HEADER), null);
});

test('production forwarding preserves the existing request authentication headers and cookies', () => {
  const incoming = new Request('https://www.example.test/', {
    headers: {
      authorization: 'Basic existing-application-header',
      [DEVELOPMENT_ACCESS_HEADER]: 'existing-header',
      cookie: `${DEV_ACCESS_HTTPS_COOKIE}=some-value; cp_admin_access_token=admin`,
    },
  });
  const forwarded = developmentRequestHeaders(incoming, { VERCEL_ENV: 'production' });
  assert.equal(forwarded.get('authorization'), incoming.headers.get('authorization'));
  assert.equal(forwarded.get(DEVELOPMENT_ACCESS_HEADER), 'existing-header');
  assert.equal(forwarded.get('cookie'), incoming.headers.get('cookie'));
  const assetRes = protectDevelopmentResponse(new Response('asset'));
  assert.equal(assetRes.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(assetRes.headers.get('cache-control'), 'private, no-store');
});
