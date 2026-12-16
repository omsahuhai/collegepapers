import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import {
  createDevAccessCookie,
  DEV_ACCESS_HTTP_COOKIE,
  DEV_ACCESS_HTTPS_COOKIE,
  DEV_ACCESS_RATE_LIMIT_MAX_FAILURES,
  DEV_ACCESS_TTL_SECONDS,
} from '../../lib/development-access.mjs';

const DEV_PASSWORD = 'staging-e2e-password-at-least-32-characters-long';
const DEV_SIGNING_SECRET = 'staging-e2e-signing-secret-at-least-32-characters';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function waitForServer(baseUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/robots.txt`, { redirect: 'manual' });
      if (res.status > 0) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} failed to become ready within ${timeoutMs}ms`);
}

function startNextServer(port, envOverrides = {}) {
  const nextBin = path.resolve('node_modules/next/dist/bin/next');
  const child = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      ...envOverrides,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  child.stdout.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    logs += chunk.toString();
  });

  return {
    child,
    getLogs: () => logs,
    stop: async () => {
      if (child.killed || child.exitCode !== null) return;
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 5000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
  };
}

function parseSetCookies(response) {
  const raw = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [];
  const parsed = new Map();
  for (const header of raw) {
    const [pair, ...attrs] = header.split(';').map((s) => s.trim());
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    parsed.set(name, { value, attrs, raw: header });
  }
  return parsed;
}

async function runFailClosedTest() {
  console.log('\n[1/4] Testing fail-closed 503 when DEV_ACCESS_SIGNING_SECRET is missing...');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = startNextServer(port, {
    VERCEL_ENV: 'preview',
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'development',
    DEV_ACCESS_PASSWORD: DEV_PASSWORD,
    DEV_ACCESS_SIGNING_SECRET: '',
  });
  try {
    await waitForServer(baseUrl);
    for (const [pathName, method] of [
      ['/', 'GET'],
      ['/dev-access', 'GET'],
      ['/api/dev-access/login', 'POST'],
      ['/api/papers/list', 'GET'],
    ]) {
      const res = await fetch(`${baseUrl}${pathName}`, {
        method,
        redirect: 'manual',
        headers: { accept: 'text/html' },
      });
      assert.equal(res.status, 503, `Expected 503 on ${method} ${pathName}, got ${res.status}`);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
      assert.equal(res.headers.get('cache-control'), 'private, no-store');
    }
    console.log('  ✓ Missing signing secret fails closed (503) across pages and APIs.');
  } finally {
    await server.stop();
  }
}

async function runStagingE2ETest() {
  console.log('\n[2/4] Testing unauthorized access, brute-force, login, cookie expiry, and anonymous student experience...');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = startNextServer(port, {
    VERCEL_ENV: 'preview',
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'development',
    DEV_ACCESS_PASSWORD: DEV_PASSWORD,
    DEV_ACCESS_SIGNING_SECRET: DEV_SIGNING_SECRET,
  });

  try {
    await waitForServer(baseUrl);

    // 1. Unauthorized browser HTML requests redirect to /dev-access
    for (const pathName of ['/', '/about', '/institutions/prsu', '/admin']) {
      const res = await fetch(`${baseUrl}${pathName}`, {
        redirect: 'manual',
        headers: { accept: 'text/html,application/xhtml+xml' },
      });
      assert.equal(res.status, 307, `Expected 307 on ${pathName}, got ${res.status}`);
      const loc = res.headers.get('location') || '';
      assert.ok(loc.includes('/dev-access'), `Expected redirect to /dev-access, got ${loc}`);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
      assert.equal(res.headers.get('cache-control'), 'private, no-store');
    }

    // 2. Direct unauthorized API/RSC/sitemap/asset access returns 401
    for (const pathName of [
      '/api/papers/list',
      '/api/papers/by-id?id=7b8f4e62-bcc6-40ba-884f-6903046146d7',
      '/api/download?id=7b8f4e62-bcc6-40ba-884f-6903046146d7&institution=2a0fc60d-afbe-43ed-8589-69af92608d62&category=regular',
      '/api/admin/dashboard',
      '/api/analytics/events',
      '/api/ai/assistant',
      '/api/og',
      '/sitemap.xml',
      '/collegepapers-share.png',
    ]) {
      const res = await fetch(`${baseUrl}${pathName}`, { redirect: 'manual' });
      assert.equal(res.status, 401, `Expected 401 on ${pathName}, got ${res.status}`);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
      assert.equal(res.headers.get('cache-control'), 'private, no-store');
    }

    // 3. /robots.txt prohibits indexing
    const robots = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robots.status, 200);
    assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
    assert.equal(robots.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

    // 4. /dev-access renders branded password access screen with noindex
    const gatePage = await fetch(`${baseUrl}/dev-access?next=%2Finstitutions%2Fprsu`, {
      headers: { accept: 'text/html' },
    });
    assert.equal(gatePage.status, 200);
    assert.equal(gatePage.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    const gateHtml = await gatePage.text();
    assert.match(gateHtml, /Development Preview Access/);
    assert.match(gateHtml, /Staging Preview/);
    assert.match(gateHtml, /<meta name="robots" content="noindex, nofollow"/);
    assert.equal(gateHtml.includes('/admin/login'), false);

    // 5. Cross-origin CSRF rejection
    const csrfRes = await fetch(`${baseUrl}/api/dev-access/login`, {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: DEV_PASSWORD }),
    });
    assert.equal(csrfRes.status, 403);

    // 6. Incorrect passwords & brute-force lockout
    const bruteIp = '198.51.100.44';
    for (let i = 0; i < DEV_ACCESS_RATE_LIMIT_MAX_FAILURES - 1; i += 1) {
      const bad = await fetch(`${baseUrl}/api/dev-access/login`, {
        method: 'POST',
        headers: {
          origin: baseUrl,
          'x-real-ip': bruteIp,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ password: 'incorrect-password' }),
      });
      assert.equal(bad.status, 401);
      assert.equal(parseSetCookies(bad).size, 0);
    }

    const lockedOut = await fetch(`${baseUrl}/api/dev-access/login`, {
      method: 'POST',
      headers: {
        origin: baseUrl,
        'x-real-ip': bruteIp,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: 'incorrect-password' }),
    });
    assert.equal(lockedOut.status, 429);
    assert.ok(Number(lockedOut.headers.get('retry-after')) > 0);

    // Locked-out IP cannot succeed even with the right password
    const lockedEvenValid = await fetch(`${baseUrl}/api/dev-access/login`, {
      method: 'POST',
      headers: {
        origin: baseUrl,
        'x-real-ip': bruteIp,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: DEV_PASSWORD }),
    });
    assert.equal(lockedEvenValid.status, 429);

    // 7. Valid incognito/browser login over simulated HTTPS (dev.collegepapers.site)
    const httpsHeaders = {
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'dev.collegepapers.site',
      origin: 'https://dev.collegepapers.site',
      'x-real-ip': '198.51.100.55',
      'content-type': 'application/json',
    };
    const httpsLogin = await fetch(`${baseUrl}/api/dev-access/login`, {
      method: 'POST',
      headers: httpsHeaders,
      body: JSON.stringify({ password: DEV_PASSWORD, next: '/institutions/prsu' }),
    });
    assert.equal(httpsLogin.status, 200);
    const httpsLoginJson = await httpsLogin.json();
    assert.equal(httpsLoginJson.ok, true);
    assert.equal(httpsLoginJson.redirectTo, '/institutions/prsu');
    const httpsCookies = parseSetCookies(httpsLogin);
    const httpsToken = httpsCookies.get(DEV_ACCESS_HTTPS_COOKIE);
    assert.ok(httpsToken?.value, 'Expected __Host-cp_dev_access cookie on HTTPS');
    assert.match(httpsToken.raw, /HttpOnly/i);
    assert.match(httpsToken.raw, /Secure/i);
    assert.match(httpsToken.raw, /SameSite=Lax/i);
    assert.match(httpsToken.raw, /Path=\//i);
    assert.match(httpsToken.raw, /Max-Age=43200/i);

    // 8. Unlocked anonymous student experience (HTTP localhost jar)
    const localLogin = await fetch(`${baseUrl}/api/dev-access/login`, {
      method: 'POST',
      headers: {
        origin: baseUrl,
        'x-real-ip': '198.51.100.56',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: DEV_PASSWORD, next: '/' }),
    });
    assert.equal(localLogin.status, 200);
    const localCookie = parseSetCookies(localLogin).get(DEV_ACCESS_HTTP_COOKIE)?.value;
    assert.ok(localCookie);
    const cookieHeader = `${DEV_ACCESS_HTTP_COOKIE}=${localCookie}`;

    const homeRes = await fetch(`${baseUrl}/`, {
      headers: { accept: 'text/html', cookie: cookieHeader },
    });
    assert.equal(homeRes.status, 200);
    assert.equal(homeRes.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.equal(homeRes.headers.get('cache-control'), 'private, no-store');
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /Pt\. Ravishankar Shukla University/);
    assert.equal(homeHtml.includes('/_vercel/insights'), false);

    // Sitemap remains 404 on development host even when unlocked
    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`, {
      headers: { cookie: cookieHeader },
    });
    assert.equal(sitemapRes.status, 404);

    // Student funnel, papers list, bookmark resolver, and download all use dev Supabase (ezbssbftfoxedcgshpjn)
    const instRes = await fetch(`${baseUrl}/institutions/sagemmc`, {
      headers: { accept: 'text/html', cookie: cookieHeader },
    });
    assert.equal(instRes.status, 200);

    const listRes = await fetch(
      `${baseUrl}/api/papers/list?institution_id=7a199525-f58d-4454-a3f4-d56338dbd867&program_id=24222bc9-aa1e-48b1-8b23-641a3c4e25f1&scheme_id=d8d7cf59-7e34-449f-b4c3-eec38662c65a&semester_id=20335d31-4e70-4903-9134-de0a4a4fa9c2&subject_id=4108bc7c-34e5-40a3-986b-7a73b3066920&student_category=regular`,
      { headers: { cookie: cookieHeader } }
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.ok(Array.isArray(listJson.papers) && listJson.papers.length >= 1);

    const downloadRes = await fetch(
      `${baseUrl}/api/download?id=05d1cb03-e7d5-4b62-b068-eec90c5d899b&institution=7a199525-f58d-4454-a3f4-d56338dbd867&category=regular`,
      { redirect: 'manual', headers: { cookie: cookieHeader } }
    );
    assert.equal(downloadRes.status, 302);
    const signedLocation = downloadRes.headers.get('location') || '';
    assert.match(signedLocation, /ezbssbftfoxedcgshpjn\.supabase\.co/);
    assert.equal(signedLocation.includes('inwwoxirmmmhtjpdeflm'), false);

    // Admin routes remain strictly protected even with valid staging cookie
    const adminPageRes = await fetch(`${baseUrl}/admin`, {
      redirect: 'manual',
      headers: { accept: 'text/html', cookie: cookieHeader },
    });
    assert.equal(adminPageRes.status, 307);
    assert.match(adminPageRes.headers.get('location') || '', /\/admin\/login/);

    const adminApiRes = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { cookie: cookieHeader },
    });
    assert.equal(adminApiRes.status, 401);

    // Visiting /dev-access while unlocked redirects to sanitized next path
    const alreadyUnlocked = await fetch(`${baseUrl}/dev-access?next=%2Fabout`, {
      redirect: 'manual',
      headers: { accept: 'text/html', cookie: cookieHeader },
    });
    assert.equal(alreadyUnlocked.status, 307);
    assert.match(alreadyUnlocked.headers.get('location') || '', /\/about$/);

    // 9. Session expiry, tampering, and wrong-host rejection
    console.log('\n[3/4] Testing session expiry, tampered cookies, and logout...');
    const expiredCookie = await createDevAccessCookie({
      secret: DEV_SIGNING_SECRET,
      password: DEV_PASSWORD,
      host: '127.0.0.1',
      nowMs: Date.now() - (DEV_ACCESS_TTL_SECONDS + 60) * 1000,
    });
    const expiredHtml = await fetch(`${baseUrl}/`, {
      redirect: 'manual',
      headers: { accept: 'text/html', cookie: `${DEV_ACCESS_HTTP_COOKIE}=${expiredCookie}` },
    });
    assert.equal(expiredHtml.status, 307);
    assert.match(expiredHtml.headers.get('location') || '', /\/dev-access/);
    assert.match(expiredHtml.headers.get('set-cookie') || '', /Max-Age=0/);

    const tamperedApi = await fetch(`${baseUrl}/api/papers/list`, {
      headers: { cookie: `${DEV_ACCESS_HTTP_COOKIE}=${localCookie}tampered` },
    });
    assert.equal(tamperedApi.status, 401);

    const wrongHostCookie = await createDevAccessCookie({
      secret: DEV_SIGNING_SECRET,
      password: DEV_PASSWORD,
      host: 'other.example.test',
    });
    const wrongHostApi = await fetch(`${baseUrl}/api/papers/list`, {
      headers: { cookie: `${DEV_ACCESS_HTTP_COOKIE}=${wrongHostCookie}` },
    });
    assert.equal(wrongHostApi.status, 401);

    // 10. Logout clears staging cookie and revokes access
    const logoutRes = await fetch(`${baseUrl}/api/dev-access/logout`, {
      method: 'POST',
      headers: { origin: baseUrl, cookie: cookieHeader },
    });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/);

    console.log('  ✓ All staging access, brute-force, incognito, expiry, and anonymous student checks passed.');
  } finally {
    await server.stop();
  }
}

function httpRequestWithHost(port, { method = 'GET', pathName = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: pathName,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function runProductionIsolationTest() {
  console.log('\n[4/4] Testing production isolation (staging gate disabled, /dev-access returns 404)...');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = startNextServer(port, {
    VERCEL_ENV: 'production',
    NEXT_PUBLIC_COLLEGEPAPERS_ENV: 'production',
    // Loopback placeholders only; no real production database is contacted.
    NEXT_PUBLIC_V2_SUPABASE_URL: 'http://127.0.0.1:59999',
    NEXT_PUBLIC_V2_SUPABASE_PUBLISHABLE_KEY: 'placeholder-publishable-key',
    V2_SUPABASE_SECRET_KEY: 'placeholder-secret-key',
    DEV_ACCESS_PASSWORD: DEV_PASSWORD,
    DEV_ACCESS_SIGNING_SECRET: DEV_SIGNING_SECRET,
  });

  try {
    await waitForServer(baseUrl);

    const aboutRes = await httpRequestWithHost(port, {
      pathName: '/about',
      headers: {
        accept: 'text/html',
        host: 'www.collegepapers.site',
      },
    });
    assert.equal(aboutRes.status, 200);
    assert.equal(aboutRes.headers['x-robots-tag'] ?? null, null);

    const devAccessPage = await httpRequestWithHost(port, {
      pathName: '/dev-access',
      headers: {
        accept: 'text/html',
        host: 'www.collegepapers.site',
      },
    });
    assert.equal(devAccessPage.status, 404);

    const devAccessLogin = await httpRequestWithHost(port, {
      method: 'POST',
      pathName: '/api/dev-access/login',
      headers: {
        host: 'www.collegepapers.site',
        origin: 'http://www.collegepapers.site',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: DEV_PASSWORD }),
    });
    assert.equal(devAccessLogin.status, 404);

    const devAccessLogout = await httpRequestWithHost(port, {
      method: 'POST',
      pathName: '/api/dev-access/logout',
      headers: {
        host: 'www.collegepapers.site',
        origin: 'http://www.collegepapers.site',
      },
    });
    assert.equal(devAccessLogout.status, 404);

    console.log('  ✓ Production mode disables staging gate and returns 404 for /dev-access routes.');
  } finally {
    await server.stop();
  }
}

await runFailClosedTest();
await runStagingE2ETest();
await runProductionIsolationTest();
console.log('\nAll development staging access E2E checks passed.');
