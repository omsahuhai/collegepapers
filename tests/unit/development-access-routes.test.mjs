import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as devAccess from '../../lib/development-access.mjs';

class MockNextResponse extends Response {
  constructor(body, init = {}) {
    super(body, init);
    this.cookieWrites = [];
    this.cookies = {
      set: (name, value, options) => {
        this.cookieWrites.push([name, value, options]);
      },
    };
  }
  static json(body, init = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    return new MockNextResponse(JSON.stringify(body), { ...init, headers });
  }
}

function loadRoute(filePath) {
  const source = fs
    .readFileSync(new URL(filePath, import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace(/^export /gm, '');
  const scope = {
    NextResponse: MockNextResponse,
    ...devAccess,
  };
  return new Function(...Object.keys(scope), `${source}\nreturn POST;`)(...Object.values(scope));
}

const loginPOST = loadRoute('../../app/api/dev-access/login/route.js');
const logoutPOST = loadRoute('../../app/api/dev-access/logout/route.js');

const password = 'isolated-test-password-at-least-32-characters';
const signingSecret = 'isolated-signing-secret-at-least-32-characters';

async function withEnv(vars, fn) {
  const prev = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

function postJson(url, body, headers = {}) {
  return new Request(url, {
    method: 'POST',
    headers: {
      origin: new URL(url).origin,
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

test('dev-access login and logout return 404 in production', async () => {
  await withEnv(
    {
      VERCEL_ENV: 'production',
      NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'production',
      DEV_ACCESS_PASSWORD: password,
      DEV_ACCESS_SIGNING_SECRET: signingSecret,
    },
    async () => {
      const loginRes = await loginPOST(postJson('https://www.collegepapers.site/api/dev-access/login', { password }));
      const logoutRes = await logoutPOST(postJson('https://www.collegepapers.site/api/dev-access/logout', {}));
      assert.equal(loginRes.status, 404);
      assert.equal(logoutRes.status, 404);
    }
  );
});

test('dev-access login enforces CSRF and fails closed when secrets are absent', async () => {
  devAccess.resetDevAccessRateLimiter();
  await withEnv(
    {
      VERCEL_ENV: 'preview',
      DEV_ACCESS_PASSWORD: undefined,
      DEV_ACCESS_SIGNING_SECRET: undefined,
    },
    async () => {
      const csrfDenied = await loginPOST(
        postJson('https://dev.collegepapers.site/api/dev-access/login', { password }, { origin: 'https://evil.test' })
      );
      assert.equal(csrfDenied.status, 403);

      const unconfigured = await loginPOST(
        postJson('https://dev.collegepapers.site/api/dev-access/login', { password })
      );
      assert.equal(unconfigured.status, 503);
    }
  );
});

test('dev-access login issues signed HttpOnly SameSite cookie on valid password and blocks brute-force', async () => {
  devAccess.resetDevAccessRateLimiter();
  await withEnv(
    {
      VERCEL_ENV: 'preview',
      DEV_ACCESS_PASSWORD: password,
      DEV_ACCESS_SIGNING_SECRET: signingSecret,
    },
    async () => {
      for (let i = 0; i < devAccess.DEV_ACCESS_RATE_LIMIT_MAX_FAILURES - 1; i += 1) {
        const bad = await loginPOST(
          postJson(
            'https://dev.collegepapers.site/api/dev-access/login',
            { password: 'wrong-password' },
            { 'x-real-ip': '198.51.100.7' }
          )
        );
        assert.equal(bad.status, 401);
        assert.equal(bad.cookieWrites.length, 0);
      }

      const lockout = await loginPOST(
        postJson(
          'https://dev.collegepapers.site/api/dev-access/login',
          { password: 'wrong-password' },
          { 'x-real-ip': '198.51.100.7' }
        )
      );
      assert.equal(lockout.status, 429);
      assert.ok(Number(lockout.headers.get('retry-after')) > 0);

      // Even correct password is blocked while IP is locked out
      const blockedValid = await loginPOST(
        postJson(
          'https://dev.collegepapers.site/api/dev-access/login',
          { password },
          { 'x-real-ip': '198.51.100.7' }
        )
      );
      assert.equal(blockedValid.status, 429);

      // Different IP unlocks cleanly with signed cookie + sanitized next path
      const ok = await loginPOST(
        postJson(
          'https://dev.collegepapers.site/api/dev-access/login',
          { password, next: 'https://evil.test/phish' },
          { 'x-real-ip': '198.51.100.8' }
        )
      );
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
      assert.equal(ok.headers.get('cache-control'), 'private, no-store');
      const body = await ok.json();
      assert.equal(body.ok, true);
      assert.equal(body.redirectTo, '/');

      const [cookieName, cookieVal, cookieOpts] = ok.cookieWrites[0];
      assert.equal(cookieName, devAccess.DEV_ACCESS_HTTPS_COOKIE);
      assert.deepEqual(cookieOpts, {
        httpOnly: true,
        sameSite: 'lax',
        secure: true,
        path: '/',
        maxAge: devAccess.DEV_ACCESS_TTL_SECONDS,
      });
      assert.equal(
        await devAccess.verifyDevAccessCookie({
          value: cookieVal,
          secret: signingSecret,
          password,
          host: 'dev.collegepapers.site',
        }),
        true
      );

      // Logout clears cookies
      const out = await logoutPOST(postJson('https://dev.collegepapers.site/api/dev-access/logout', {}));
      assert.equal(out.status, 200);
      assert.equal(out.cookieWrites[0][0], devAccess.DEV_ACCESS_HTTPS_COOKIE);
      assert.equal(out.cookieWrites[0][2].maxAge, 0);
    }
  );
});
