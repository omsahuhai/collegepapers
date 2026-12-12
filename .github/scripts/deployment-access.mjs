import assert from 'node:assert/strict';

function privateUrl(value, base) {
  try {
    return new URL(value, base);
  } catch {
    // URL errors retain their input, which may contain a share capability.
    throw new Error('Deployment verification URL is invalid');
  }
}

function sameOriginUrl(value, origin) {
  const url = privateUrl(value, origin);
  assert.ok(url.origin === origin && !url.username && !url.password,
    'Deployment verification cannot send credentials to another origin');
  return url;
}

// Shareable links bootstrap a deployment cookie. They are not project-wide
// automation bypass secrets and cannot use that secret's request header.
// Keep the link and cookie exclusively in this process's memory.
export async function createDeploymentAccess(origin, shareSecret, {
  headers: defaults = {}, fetchImpl = fetch,
} = {}) {
  const root = privateUrl(origin);
  assert.ok(root.protocol === 'https:' && root.origin === origin && !root.username && !root.password,
    'A secure deployment origin is required');
  assert.ok(typeof shareSecret === 'string' && shareSecret.length > 0,
    'Temporary deployment access is required');
  const bootstrap = privateUrl('/', root);
  bootstrap.searchParams.set('_vercel_share', shareSecret);
  let response;
  try {
    response = await fetchImpl(bootstrap, {
      redirect: 'manual', headers: new Headers(defaults), signal: AbortSignal.timeout(20000),
    });
  } catch {
    // A raw client error may include the capability-bearing bootstrap URL.
    throw new Error('Temporary deployment access bootstrap failed');
  }
  assert.ok([200, 302, 303, 307, 308].includes(response.status),
    'Temporary deployment access was refused');
  const location = response.headers.get('location');
  if (location) sameOriginUrl(location, origin);
  const cookies = new Map();
  for (const header of response.headers.getSetCookie?.() || []) {
    const pair = header.split(';', 1)[0];
    const separator = pair.indexOf('=');
    if (separator > 0) cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1));
  }
  assert.ok(cookies.get('_vercel_jwt'), 'Temporary deployment access cookie was unavailable');

  return async function request(path, options = {}) {
    const url = sameOriginUrl(path, origin);
    assert.ok(!url.searchParams.has('_vercel_share'), 'Share access must use its private bootstrap');
    const headers = new Headers(defaults);
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    const appCookies = (headers.get('cookie') || '').split(';').map(value => value.trim()).filter(Boolean);
    assert.ok(appCookies.every(pair => !cookies.has(pair.split('=', 1)[0].trim())),
      'Application cookies cannot replace deployment access');
    headers.set('cookie', [...cookies].map(([key, value]) => key + '=' + value).concat(appCookies).join('; '));
    try {
      return await fetchImpl(url, {
        ...options, redirect: 'manual', headers, signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error('Protected deployment request failed');
    }
  };
}
