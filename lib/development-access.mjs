export const DEVELOPMENT_ROBOTS = 'noindex, nofollow, noarchive';
export const DEVELOPMENT_ACCESS_HEADER = 'x-collegepapers-development-access';
export const DEV_ACCESS_PATH = '/dev-access';
export const DEV_ACCESS_LOGIN_PATH = '/api/dev-access/login';
export const DEV_ACCESS_LOGOUT_PATH = '/api/dev-access/logout';
export const DEV_ACCESS_HTTPS_COOKIE = '__Host-cp_dev_access';
export const DEV_ACCESS_HTTP_COOKIE = 'cp_dev_access';
export const DEV_ACCESS_TTL_SECONDS = 12 * 60 * 60;
export const DEV_ACCESS_MIN_SECRET_LENGTH = 32;
export const DEV_ACCESS_MAX_PASSWORD_LENGTH = 512;

export const DEV_ACCESS_RATE_LIMIT_MAX_FAILURES = 5;
export const DEV_ACCESS_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const DEV_ACCESS_LOCKOUT_MS = 15 * 60 * 1000;
export const DEV_ACCESS_GLOBAL_MAX_FAILURES = 30;
export const DEV_ACCESS_GLOBAL_WINDOW_MS = 5 * 60 * 1000;
export const DEV_ACCESS_GLOBAL_LOCKOUT_MS = 5 * 60 * 1000;
export const DEV_ACCESS_FAILURE_DELAY_MS = 300;

const MAX_RATE_LIMIT_ENTRIES = 2000;
const STAGING_COOKIE_NAMES = new Set([DEV_ACCESS_HTTPS_COOKIE, DEV_ACCESS_HTTP_COOKIE]);
const LOCAL_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

const ipFailureStore = new Map();
let globalFailureState = { count: 0, windowStartMs: 0, lockedUntilMs: 0 };

export function isDevelopmentDeployment(env = process.env) {
  return env.VERCEL_ENV === 'preview' ||
    env.NEXT_PUBLIC_COLLEGEPAPERS_ENV === 'development';
}

export function protectDevelopmentResponse(response) {
  response.headers.set('X-Robots-Tag', DEVELOPMENT_ROBOTS);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export function getDevelopmentAccessConfig(env = process.env) {
  const password = typeof env.DEV_ACCESS_PASSWORD === 'string' ? env.DEV_ACCESS_PASSWORD : '';
  const signingSecret = typeof env.DEV_ACCESS_SIGNING_SECRET === 'string'
    ? env.DEV_ACCESS_SIGNING_SECRET
    : '';

  if (password.length < DEV_ACCESS_MIN_SECRET_LENGTH) {
    return { ok: false, reason: 'missing_password' };
  }
  if (signingSecret.length < DEV_ACCESS_MIN_SECRET_LENGTH) {
    return { ok: false, reason: 'missing_signing_secret' };
  }
  if (password === signingSecret) {
    return { ok: false, reason: 'reused_secret' };
  }
  return { ok: true, password, signingSecret };
}

function parseCookieHeader(cookieHeader) {
  const parsed = new Map();
  if (typeof cookieHeader !== 'string' || !cookieHeader) return parsed;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const name = part.slice(0, eqIndex).trim();
    const value = part.slice(eqIndex + 1).trim();
    if (name) parsed.set(name, value);
  }
  return parsed;
}

function readCookieValue(request, name) {
  const fromHeaders = parseCookieHeader(request.headers.get('cookie') || '').get(name);
  if (fromHeaders !== undefined) return fromHeaders;
  return request.cookies?.get?.(name)?.value || '';
}

function serializeCookieHeader(name, value, { httpOnly = true, sameSite = 'Lax', secure = false, path = '/', maxAge } = {}) {
  const segments = [`${name}=${value}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (typeof maxAge === 'number') {
    segments.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  if (httpOnly) segments.push('HttpOnly');
  if (secure) segments.push('Secure');
  return segments.join('; ');
}

export function isHttpsRequest(request) {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function getDevAccessCookieName(request) {
  return isHttpsRequest(request) ? DEV_ACCESS_HTTPS_COOKIE : DEV_ACCESS_HTTP_COOKIE;
}

export function buildDevAccessCookieOptions({ isHttps, maxAge }) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isHttps),
    path: '/',
    maxAge,
  };
}

export function clearDevAccessCookiesOnResponse(response, request) {
  const isHttps = isHttpsRequest(request);
  const names = isHttps
    ? [DEV_ACCESS_HTTPS_COOKIE, DEV_ACCESS_HTTP_COOKIE]
    : [DEV_ACCESS_HTTP_COOKIE];
  for (const name of names) {
    response.headers.append(
      'Set-Cookie',
      serializeCookieHeader(name, '', {
        httpOnly: true,
        sameSite: 'Lax',
        secure: isHttps,
        path: '/',
        maxAge: 0,
      })
    );
  }
  return response;
}

export function resolveRequestHost(request) {
  const hostHeader =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (hostHeader) {
    const first = hostHeader.split(',')[0].trim();
    if (first) {
      try {
        return new URL(`http://${first}`).host.toLowerCase();
      } catch {
        return first.toLowerCase();
      }
    }
  }
  try {
    return new URL(request.url).host.toLowerCase();
  } catch {
    return '';
  }
}

export function resolveRequestHostname(request) {
  const hostHeader =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (hostHeader) {
    const first = hostHeader.split(',')[0].trim();
    if (first) {
      try {
        return new URL(`http://${first}`).hostname.toLowerCase();
      } catch {
        return '';
      }
    }
  }
  try {
    return new URL(request.url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function verifyDevSameOriginRequest(request) {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { ok: false, reason: 'Cross-site requests are forbidden.' };
  }

  const expectedHost = resolveRequestHost(request);
  const origin = request.headers.get('origin');
  if (origin) {
    if (!expectedHost) {
      return { ok: false, reason: 'Unable to verify host for Origin validation.' };
    }
    try {
      if (new URL(origin).host.toLowerCase() !== expectedHost) {
        return { ok: false, reason: 'Cross-origin requests are forbidden.' };
      }
    } catch {
      return { ok: false, reason: 'Invalid Origin header.' };
    }
    return { ok: true };
  }

  const referer = request.headers.get('referer');
  if (referer) {
    if (!expectedHost) {
      return { ok: false, reason: 'Unable to verify host for Referer validation.' };
    }
    try {
      if (new URL(referer).host.toLowerCase() !== expectedHost) {
        return { ok: false, reason: 'Cross-site Referer requests are forbidden.' };
      }
    } catch {
      return { ok: false, reason: 'Invalid Referer header.' };
    }
  }

  return { ok: true };
}

export function sanitizeDevRedirectPath(nextPath) {
  if (typeof nextPath !== 'string') return '/';
  const trimmed = nextPath.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/';
  }
  if (/[\r\n\0]/.test(trimmed)) {
    return '/';
  }
  try {
    const parsed = new URL(trimmed, 'https://staging.invalid');
    if (parsed.origin !== 'https://staging.invalid') return '/';
    const clean = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (
      clean === DEV_ACCESS_PATH ||
      clean.startsWith(`${DEV_ACCESS_PATH}?`) ||
      clean.startsWith(`${DEV_ACCESS_PATH}/`) ||
      clean.startsWith('/api/dev-access')
    ) {
      return '/';
    }
    return clean;
  } catch {
    return '/';
  }
}

// Call only after the development gate succeeds. Its credentials authenticate
// the deployment, so application routes must still see their own Bearer/cookie
// authentication independently.
export function developmentRequestHeaders(request, env = process.env) {
  const headers = new Headers(request.headers);
  if (isDevelopmentDeployment(env)) {
    headers.delete(DEVELOPMENT_ACCESS_HEADER);
    if (/^Basic(?:\s|$)/i.test(headers.get('authorization') || '')) {
      headers.delete('authorization');
    }
    const rawCookie = headers.get('cookie');
    if (rawCookie) {
      const kept = rawCookie
        .split(';')
        .map((segment) => segment.trim())
        .filter((segment) => {
          if (!segment) return false;
          const eqIdx = segment.indexOf('=');
          const name = (eqIdx >= 0 ? segment.slice(0, eqIdx) : segment).trim();
          return !STAGING_COOKIE_NAMES.has(name);
        });
      if (kept.length > 0) headers.set('cookie', kept.join('; '));
      else headers.delete('cookie');
    }
  }
  return headers;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  const base64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(binary, 'binary').toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input) {
  const normalized = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*$/.test(normalized)) {
    throw new Error('Invalid base64url input.');
  }
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Hash both inputs so the comparison always visits the same number of bytes.
export async function credentialsMatch(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string') return false;
  const [left, right] = await Promise.all(
    [received, expected].map((value) =>
      globalThis.crypto.subtle.digest('SHA-256', TEXT_ENCODER.encode(value))
    )
  );
  return timingSafeEqualBytes(new Uint8Array(left), new Uint8Array(right));
}

async function importHmacKey(secret, usages = ['sign', 'verify']) {
  return globalThis.crypto.subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

async function computePasswordVersionTag(secret, password) {
  const key = await importHmacKey(secret, ['sign']);
  const sig = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    TEXT_ENCODER.encode(`dev-access-pw-v1:${password}`)
  );
  return bytesToBase64Url(new Uint8Array(sig).subarray(0, 16));
}

export async function createDevAccessCookie({
  secret,
  password,
  host,
  nowMs = Date.now(),
  ttlSeconds = DEV_ACCESS_TTL_SECONDS,
}) {
  if (
    typeof secret !== 'string' ||
    secret.length < DEV_ACCESS_MIN_SECRET_LENGTH ||
    typeof password !== 'string' ||
    password.length < DEV_ACCESS_MIN_SECRET_LENGTH ||
    secret === password ||
    typeof host !== 'string' ||
    !host
  ) {
    throw new Error('Development access signing is not configured.');
  }

  const normalizedHost = host.trim().toLowerCase();
  const iat = Math.floor(nowMs / 1000);
  const safeTtl = Math.max(1, Math.min(DEV_ACCESS_TTL_SECONDS, Math.floor(Number(ttlSeconds) || DEV_ACCESS_TTL_SECONDS)));
  const exp = iat + safeTtl;
  const nonceBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(nonceBytes);
  const pv = await computePasswordVersionTag(secret, password);

  const payload = {
    v: 1,
    scope: 'dev_access',
    host: normalizedHost,
    iat,
    exp,
    jti: bytesToBase64Url(nonceBytes),
    pv,
  };

  const payloadB64 = bytesToBase64Url(TEXT_ENCODER.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, ['sign']);
  const sigBytes = await globalThis.crypto.subtle.sign('HMAC', key, TEXT_ENCODER.encode(payloadB64));
  return `${payloadB64}.${bytesToBase64Url(sigBytes)}`;
}

export async function verifyDevAccessCookie({
  value,
  secret,
  password,
  host,
  nowMs = Date.now(),
}) {
  if (
    typeof value !== 'string' ||
    !value ||
    typeof secret !== 'string' ||
    secret.length < DEV_ACCESS_MIN_SECRET_LENGTH ||
    typeof password !== 'string' ||
    password.length < DEV_ACCESS_MIN_SECRET_LENGTH ||
    secret === password ||
    typeof host !== 'string' ||
    !host
  ) {
    return false;
  }

  const parts = value.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [payloadB64, sigB64] = parts;

  try {
    const sigBytes = base64UrlToBytes(sigB64);
    const key = await importHmacKey(secret, ['verify']);
    const sigValid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      TEXT_ENCODER.encode(payloadB64)
    );
    if (!sigValid) return false;

    const payload = JSON.parse(TEXT_DECODER.decode(base64UrlToBytes(payloadB64)));
    if (!payload || typeof payload !== 'object') return false;
    if (payload.v !== 1 || payload.scope !== 'dev_access') return false;
    if (payload.host !== host.trim().toLowerCase()) return false;
    if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp)) return false;

    const nowSec = Math.floor(nowMs / 1000);
    if (nowSec < payload.iat - 5) return false;
    if (nowSec >= payload.exp) return false;
    if (payload.exp - payload.iat > DEV_ACCESS_TTL_SECONDS) return false;

    const expectedPv = await computePasswordVersionTag(secret, password);
    if (typeof payload.pv !== 'string') return false;
    return timingSafeEqualBytes(
      TEXT_ENCODER.encode(payload.pv),
      TEXT_ENCODER.encode(expectedPv)
    );
  } catch {
    return false;
  }
}

export function resolveDevAccessClientIp(request) {
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    const first = vercelIp.split(',')[0].trim();
    if (first) return first.slice(0, 128).toLowerCase();
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    const trimmed = realIp.trim();
    if (trimmed) return trimmed.slice(0, 128).toLowerCase();
  }
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0].trim();
    if (first) return first.slice(0, 128).toLowerCase();
  }
  return 'unknown';
}

function pruneExpiredRateLimits(nowMs) {
  for (const [key, entry] of ipFailureStore.entries()) {
    const windowExpired = nowMs - entry.windowStartMs >= DEV_ACCESS_RATE_LIMIT_WINDOW_MS;
    const lockExpired = entry.lockedUntilMs <= nowMs;
    if (windowExpired && lockExpired) {
      ipFailureStore.delete(key);
    }
  }
  while (ipFailureStore.size >= MAX_RATE_LIMIT_ENTRIES) {
    const oldest = ipFailureStore.keys().next().value;
    if (!oldest) break;
    ipFailureStore.delete(oldest);
  }
}

export function checkDevAccessRateLimit(request, { nowMs = Date.now() } = {}) {
  if (globalFailureState.lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((globalFailureState.lockedUntilMs - nowMs) / 1000)),
      scope: 'global',
    };
  }
  if (nowMs - globalFailureState.windowStartMs >= DEV_ACCESS_GLOBAL_WINDOW_MS) {
    globalFailureState = { count: 0, windowStartMs: nowMs, lockedUntilMs: 0 };
  }

  const clientIp = resolveDevAccessClientIp(request);
  const entry = ipFailureStore.get(clientIp);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };

  if (entry.lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntilMs - nowMs) / 1000)),
      scope: 'ip',
    };
  }
  if (nowMs - entry.windowStartMs >= DEV_ACCESS_RATE_LIMIT_WINDOW_MS) {
    ipFailureStore.delete(clientIp);
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordDevAccessFailure(request, { nowMs = Date.now() } = {}) {
  pruneExpiredRateLimits(nowMs);

  if (
    globalFailureState.windowStartMs === 0 ||
    nowMs - globalFailureState.windowStartMs >= DEV_ACCESS_GLOBAL_WINDOW_MS
  ) {
    globalFailureState = { count: 0, windowStartMs: nowMs, lockedUntilMs: 0 };
  }
  globalFailureState.count += 1;
  if (globalFailureState.count >= DEV_ACCESS_GLOBAL_MAX_FAILURES) {
    globalFailureState.lockedUntilMs = Math.max(
      globalFailureState.lockedUntilMs,
      nowMs + DEV_ACCESS_GLOBAL_LOCKOUT_MS
    );
  }

  const clientIp = resolveDevAccessClientIp(request);
  const existing = ipFailureStore.get(clientIp);
  let entry;
  if (!existing || nowMs - existing.windowStartMs >= DEV_ACCESS_RATE_LIMIT_WINDOW_MS) {
    entry = { count: 1, windowStartMs: nowMs, lockedUntilMs: 0 };
  } else {
    entry = { ...existing, count: existing.count + 1 };
  }

  if (entry.count >= DEV_ACCESS_RATE_LIMIT_MAX_FAILURES) {
    entry.lockedUntilMs = Math.max(entry.lockedUntilMs, nowMs + DEV_ACCESS_LOCKOUT_MS);
  }
  ipFailureStore.set(clientIp, entry);

  const lockedUntilMs = Math.max(entry.lockedUntilMs, globalFailureState.lockedUntilMs);
  if (lockedUntilMs > nowMs) {
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
    };
  }
  return { locked: false, retryAfterSeconds: 0 };
}

export function clearDevAccessFailures(request) {
  const clientIp = resolveDevAccessClientIp(request);
  ipFailureStore.delete(clientIp);
}

export function resetDevAccessRateLimiter() {
  ipFailureStore.clear();
  globalFailureState = { count: 0, windowStartMs: 0, lockedUntilMs: 0 };
}

function isLoopbackHost(hostHeader) {
  if (!hostHeader) return false;
  const first = hostHeader.split(',')[0].trim();
  if (!first) return false;
  try {
    const { hostname } = new URL(`http://${first}`);
    return LOCAL_DEV_HOSTNAMES.has(hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Allows password-free access only for a local `next dev` server on loopback,
 * keeping Vercel previews (`dev.collegepapers.site`) and forwarded hosts gated.
 */
export function isLocalDevServer(request, env = process.env) {
  if (env.DEV_ACCESS_ENFORCE_LOCAL === 'true') {
    return false;
  }
  if (env.NODE_ENV !== 'development' || env.VERCEL || env.VERCEL_ENV) {
    return false;
  }
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (forwardedHost && !isLoopbackHost(forwardedHost)) {
    return false;
  }
  try {
    const { hostname } = new URL(request.url);
    return LOCAL_DEV_HOSTNAMES.has(hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isStaticFrameworkAsset(pathname, method) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (!pathname.startsWith('/_next/static/')) return false;
  if (pathname.includes('..') || pathname.includes('\\')) return false;
  return true;
}

function isBrowserHtmlNavigation(request, pathname) {
  const method = (request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname === '/sitemap.xml' ||
    pathname.startsWith('/sitemap/')
  ) {
    return false;
  }
  if (
    request.headers.get('rsc') ||
    request.headers.get('next-router-prefetch') ||
    request.headers.get('purpose') === 'prefetch'
  ) {
    return false;
  }
  const accept = (request.headers.get('accept') || '').toLowerCase();
  return accept.includes('text/html');
}

function buildRateLimitedResponse(retryAfterSeconds) {
  return protectDevelopmentResponse(
    Response.json(
      {
        ok: false,
        error: `Too many failed attempts. Please try again in ${retryAfterSeconds} seconds.`,
        retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSeconds),
        },
      }
    )
  );
}

// Returns a response only when the request must stop before application code.
export async function developmentAccessGate(request, env = process.env, { nowMs = Date.now() } = {}) {
  if (!isDevelopmentDeployment(env)) return null;
  if (isLocalDevServer(request, env)) return null;

  const config = getDevelopmentAccessConfig(env);
  if (!config.ok) {
    return protectDevelopmentResponse(
      new Response('Development access is not configured.', { status: 503 })
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(request.url);
  } catch {
    return protectDevelopmentResponse(
      Response.json({ error: 'Invalid request URL.' }, { status: 400 })
    );
  }

  const { pathname, search } = parsedUrl;
  const method = (request.method || 'GET').toUpperCase();

  if (pathname === '/robots.txt' && (method === 'GET' || method === 'HEAD')) {
    return protectDevelopmentResponse(
      new Response('User-agent: *\nDisallow: /\n', {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    );
  }

  if (isStaticFrameworkAsset(pathname, method)) {
    return null;
  }

  // Programmatic CI/smoke access via server-only secret header.
  const headerCredential = request.headers.get(DEVELOPMENT_ACCESS_HEADER);
  if (headerCredential !== null && headerCredential !== '') {
    const rate = checkDevAccessRateLimit(request, { nowMs });
    if (!rate.allowed) {
      return buildRateLimitedResponse(rate.retryAfterSeconds);
    }
    if (
      headerCredential.length <= DEV_ACCESS_MAX_PASSWORD_LENGTH &&
      (await credentialsMatch(headerCredential, config.password))
    ) {
      clearDevAccessFailures(request);
      return null;
    }
    const failure = recordDevAccessFailure(request, { nowMs });
    if (failure.locked) {
      return buildRateLimitedResponse(failure.retryAfterSeconds);
    }
    return protectDevelopmentResponse(
      Response.json({ error: 'Development authentication required.' }, { status: 401 })
    );
  }

  // Browser staging session cookie.
  const cookieName = getDevAccessCookieName(request);
  const cookieValue = readCookieValue(request, cookieName);
  const requestHost = resolveRequestHostname(request);
  const hasValidCookie = cookieValue
    ? await verifyDevAccessCookie({
        value: cookieValue,
        secret: config.signingSecret,
        password: config.password,
        host: requestHost,
        nowMs,
      })
    : false;

  if (hasValidCookie) {
    if (pathname === DEV_ACCESS_PATH && (method === 'GET' || method === 'HEAD')) {
      const target = sanitizeDevRedirectPath(parsedUrl.searchParams.get('next'));
      return protectDevelopmentResponse(
        new Response(null, {
          status: 307,
          headers: { Location: new URL(target, parsedUrl.origin).toString() },
        })
      );
    }
    return null;
  }

  // Unauthenticated staging access endpoints.
  if (pathname === DEV_ACCESS_PATH && (method === 'GET' || method === 'HEAD')) {
    return null;
  }
  if ((pathname === DEV_ACCESS_LOGIN_PATH || pathname === DEV_ACCESS_LOGOUT_PATH) && method === 'POST') {
    return null;
  }

  // Redirect unauthenticated browser page navigations to the branded password screen.
  if (isBrowserHtmlNavigation(request, pathname)) {
    const accessUrl = new URL(DEV_ACCESS_PATH, parsedUrl.origin);
    const requestedPath = sanitizeDevRedirectPath(`${pathname}${search || ''}`);
    if (requestedPath && requestedPath !== '/') {
      accessUrl.searchParams.set('next', requestedPath);
    }
    const res = new Response(null, {
      status: 307,
      headers: { Location: accessUrl.toString() },
    });
    if (cookieValue || readCookieValue(request, DEV_ACCESS_HTTP_COOKIE)) {
      clearDevAccessCookiesOnResponse(res, request);
    }
    return protectDevelopmentResponse(res);
  }

  // Block direct API, RSC, non-HTML, sitemap, and asset access fail-closed.
  const res = Response.json(
    { error: 'Development authentication required.' },
    { status: 401 }
  );
  if (cookieValue || readCookieValue(request, DEV_ACCESS_HTTP_COOKIE)) {
    clearDevAccessCookiesOnResponse(res, request);
  }
  return protectDevelopmentResponse(res);
}
