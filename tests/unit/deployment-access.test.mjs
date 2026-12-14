import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeploymentAccess } from '../../.github/scripts/deployment-access.mjs';

const origin = 'https://fixture.vercel.app';
const token = 'fixture-share-capability';
function bootstrap({ status = 302, cookie = true, location = '/' } = {}) {
  const headers = new Headers(location ? { location } : {});
  if (cookie) {
    headers.append('set-cookie', '_vercel_jwt=fixture-session; Path=/; Secure; HttpOnly');
    headers.append('set-cookie', '_vercel_uid=fixture-user; Path=/; Secure');
  }
  return new Response(null, { status, headers });
}

test('share bootstrap keeps capability in one request then uses deployment cookies', async () => {
  const calls = [];
  const access = await createDeploymentAccess(origin, token, {
    headers: { 'x-collegepapers-development-access': 'fixture-gate' },
    fetchImpl: async (url, options) => {
      calls.push({ url: new URL(url), options });
      return calls.length === 1 ? bootstrap() : new Response('ok');
    },
  });
  assert.equal(calls[0].url.searchParams.get('_vercel_share'), token);
  assert.equal(calls[0].options.redirect, 'manual');
  assert.equal(calls[0].options.headers.get('x-vercel-protection-bypass'), null);
  const response = await access('/api/example', { headers: { Cookie: 'cp_admin_access_token=fixture-admin' } });
  assert.equal(response.status, 200);
  assert.equal(calls[1].url.href, origin + '/api/example');
  assert.equal(calls[1].options.redirect, 'manual');
  assert.equal(calls[1].options.headers.get('cookie'), '_vercel_jwt=fixture-session; _vercel_uid=fixture-user; cp_admin_access_token=fixture-admin');
  assert.equal(calls[1].options.headers.get('x-collegepapers-development-access'), 'fixture-gate');
  assert.equal(calls[1].url.href.includes(token), false);
});

test('bootstrap refuses failed status, missing access cookie and external redirect', async () => {
  for (const response of [bootstrap({ status: 401 }), bootstrap({ cookie: false }), bootstrap({ location: 'https://external.test/' })]) {
    const calls = [];
    await assert.rejects(createDeploymentAccess(origin, token, {
      fetchImpl: async (url, options) => { calls.push({ url, options }); return response; },
    }));
    assert.equal(calls.length, 1, 'No bootstrap redirect should be followed');
  }
});

test('invalid origins fail before any capability-bearing request', async () => {
  for (const value of ['http://fixture.vercel.app', origin + '/path', 'https://name:password@fixture.vercel.app']) {
    let calls = 0;
    await assert.rejects(createDeploymentAccess(value, token, {
      fetchImpl: async () => { calls += 1; return bootstrap(); },
    }));
    assert.equal(calls, 0);
  }
});

test('authenticated client rejects cross-origin paths and share-token reuse before fetch', async () => {
  const calls = [];
  const access = await createDeploymentAccess(origin, token, {
    fetchImpl: async (url, options) => { calls.push({ url, options }); return bootstrap(); },
  });
  for (const path of ['https://external.test/api', '//external.test/api', 'https://user:pass@fixture.vercel.app/api', '/?_vercel_share=other']) {
    await assert.rejects(access(path));
  }
  assert.equal(calls.length, 1);
  await assert.rejects(access('/', { headers: { cookie: '_vercel_jwt=untrusted' } }));
  assert.equal(calls.length, 1);
});

test('caller may remove the separate dev gate without removing deployment access', async () => {
  const calls = [];
  const access = await createDeploymentAccess(origin, token, {
    headers: { 'x-collegepapers-development-access': 'fixture-gate' },
    fetchImpl: async (url, options) => { calls.push({ url, options }); return calls.length === 1 ? bootstrap() : new Response(null, { status: 401 }); },
  });
  assert.equal((await access('/', { headers: { 'x-collegepapers-development-access': '' } })).status, 401);
  assert.equal(calls[1].options.headers.get('x-collegepapers-development-access'), '');
  assert.match(calls[1].options.headers.get('cookie'), /_vercel_jwt=/);
});

test('client errors never retain the share URL or session cookie in messages', async () => {
  await assert.rejects(createDeploymentAccess(origin, token, {
    fetchImpl: async url => { throw new Error(String(url)); },
  }), error => !error.message.includes(token) && error.message === 'Temporary deployment access bootstrap failed');
  let calls = 0;
  const access = await createDeploymentAccess(origin, token, {
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return bootstrap();
      throw new Error('fixture-session');
    },
  });
  await assert.rejects(access('/api/example'), error => error.message === 'Protected deployment request failed' && !error.message.includes('fixture-session'));
});

test('malformed redirect, origin and request URLs never retain capability-bearing input', async () => {
  const sentinel = 'fixture-private-capability-sentinel';
  const malformed = 'https://[' + sentinel + '?_vercel_share=' + sentinel;
  const isPrivateError = error => {
    assert.equal(error.message, 'Deployment verification URL is invalid');
    assert.equal(String(error).includes(sentinel), false);
    assert.equal(error.stack.includes(sentinel), false);
    assert.equal(JSON.stringify(error).includes(sentinel), false);
    assert.equal('input' in error, false);
    assert.equal('cause' in error, false);
    return true;
  };
  await assert.rejects(createDeploymentAccess(origin, token, {
    fetchImpl: async () => bootstrap({ location: malformed }),
  }), isPrivateError);
  let calls = 0;
  await assert.rejects(createDeploymentAccess(malformed, token, {
    fetchImpl: async () => { calls += 1; return bootstrap(); },
  }), isPrivateError);
  assert.equal(calls, 0);
  const access = await createDeploymentAccess(origin, token, {
    fetchImpl: async () => { calls += 1; return bootstrap(); },
  });
  await assert.rejects(access(malformed), isPrivateError);
  assert.equal(calls, 1, 'Malformed request URLs cannot reach the network');
});
