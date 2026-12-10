/**
 * Short-lived (15s) verified admin session cache shared across Edge Middleware and Node SSR/APIs.
 *
 * Uses Web Crypto (crypto.subtle) exclusively so the exact same signing/verification logic runs
 * in both Next.js Edge Runtime (middleware.js) and Node.js server functions/routes.
 *
 * Security model:
 * - Never trusts client-decoded JWT claims without prior server verification against Supabase Auth + admin_roles.
 * - Mints an HMAC-SHA256 signed payload bound to the SHA-256 digest of the exact access_token and capped at
 *   min(now + ADMIN_SESSION_CACHE_TTL_SECONDS, jwt.exp).
 * - Revocation trade-off (Task 10.3): role revocations or session deletions still revoke Supabase Auth
 *   immediately in DB, while active browser cookies within the 15s window remain trusted for up to 15s
 *   before re-verification triggers.
 */

import { ADMIN_SESSION_CACHE_TTL_SECONDS } from './constants.js';
import { isProductionEnvironment } from '../supabase-public-config.js';

const MAX_IN_MEMORY_ENTRIES = 500;
const inMemorySessionCache = new Map();

let cachedKeySecret = null;
let cachedCryptoKeyPromise = null;

function getCacheSecret() {
  if (isProductionEnvironment()) {
    return process.env.V2_SUPABASE_SECRET_KEY || '';
  }
  return (
    process.env.SUPABASE_JWT_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.AI_WORKER_SECRET ||
    ''
  );
}

function getHmacKey() {
  const secret = getCacheSecret();
  if (!secret || !globalThis.crypto?.subtle) return null;
  if (cachedKeySecret !== secret || !cachedCryptoKeyPromise) {
    cachedKeySecret = secret;
    const enc = new TextEncoder().encode(secret);
    cachedCryptoKeyPromise = globalThis.crypto.subtle.importKey(
      'raw',
      enc,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    );
  }
  return cachedCryptoKeyPromise;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(binary, 'binary').toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input) {
  const normalized = String(input || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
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

export function extractJwtExpSeconds(accessToken) {
  if (typeof accessToken !== 'string') return null;
  const parts = accessToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const jsonBytes = base64UrlToBytes(parts[1]);
    const payload = JSON.parse(new TextDecoder().decode(jsonBytes));
    return typeof payload?.exp === 'number' && Number.isFinite(payload.exp)
      ? Math.floor(payload.exp)
      : null;
  } catch {
    return null;
  }
}

export async function digestAccessToken(accessToken) {
  if (typeof accessToken !== 'string' || !accessToken || !globalThis.crypto?.subtle) {
    return '';
  }
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(accessToken)
  );
  return bytesToBase64Url(new Uint8Array(digest).subarray(0, 18));
}

export async function signVerifiedAdminSessionCookie(
  session,
  accessToken,
  { nowMs = Date.now(), ttlSeconds = ADMIN_SESSION_CACHE_TTL_SECONDS } = {}
) {
  if (!session || session.status !== 'authorized' || !accessToken) return null;
  const key = await getHmacKey();
  if (!key) return null;

  const nowSec = Math.floor(nowMs / 1000);
  const jwtExp = extractJwtExpSeconds(accessToken);
  const maxExp = nowSec + Math.max(1, Number(ttlSeconds) || ADMIN_SESSION_CACHE_TTL_SECONDS);
  const exp = jwtExp && jwtExp > nowSec ? Math.min(maxExp, jwtExp) : maxExp;
  if (exp <= nowSec) return null;

  const tok = await digestAccessToken(accessToken);
  if (!tok) return null;

  const compactRoles = Array.isArray(session.roles)
    ? session.roles.map((r) => ({
        id: r.id || null,
        role: r.role,
        institution_id: r.institution_id ?? null,
        is_active: true,
        institution: r.institution || null,
      }))
    : [
        {
          id: null,
          role: session.role,
          institution_id: session.institutionId ?? null,
          is_active: true,
          institution: session.institution || null,
        },
      ];

  const payload = {
    v: 1,
    sub: session.userId,
    email: session.email || '',
    role: session.role,
    instId: session.role === 'super_admin' ? null : session.institutionId ?? null,
    inst: session.role === 'super_admin' ? null : session.institution || null,
    mustChg: Boolean(session.mustChangePassword),
    roles: compactRoles,
    tok,
    exp,
  };

  const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sigBytes = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payloadB64)
  );
  const sigB64 = bytesToBase64Url(sigBytes);
  return `${payloadB64}.${sigB64}`;
}

export async function verifySignedAdminSessionCookie(
  cookieValue,
  accessToken,
  { nowMs = Date.now() } = {}
) {
  if (
    typeof cookieValue !== 'string' ||
    !cookieValue.includes('.') ||
    typeof accessToken !== 'string' ||
    !accessToken
  ) {
    return null;
  }

  const key = await getHmacKey();
  if (!key) return null;

  const dotIdx = cookieValue.indexOf('.');
  const payloadB64 = cookieValue.slice(0, dotIdx);
  const sigB64 = cookieValue.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64 || sigB64.includes('.')) return null;

  try {
    const sigBytes = base64UrlToBytes(sigB64);
    const valid = await globalThis.crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return null;

    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
    const nowSec = Math.floor(nowMs / 1000);
    if (!payload || payload.v !== 1 || !payload.sub || !payload.role) return null;
    if (typeof payload.exp !== 'number' || nowSec >= payload.exp) return null;

    const expectedTok = await digestAccessToken(accessToken);
    if (!expectedTok || payload.tok !== expectedTok) return null;

    const jwtExp = extractJwtExpSeconds(accessToken);
    if (jwtExp && nowSec >= jwtExp) return null;

    return {
      status: 'authorized',
      userId: payload.sub,
      email: payload.email || '',
      role: payload.role,
      institutionId: payload.role === 'super_admin' ? null : payload.instId ?? null,
      institution: payload.role === 'super_admin' ? null : payload.inst ?? null,
      mustChangePassword: Boolean(payload.mustChg),
      accessToken,
      user: {
        id: payload.sub,
        email: payload.email || '',
      },
      roles: Array.isArray(payload.roles) ? payload.roles : [],
      primaryRole: payload.role,
      fromCache: true,
    };
  } catch {
    return null;
  }
}

export function getInMemoryAdminSession(accessToken, nowMs = Date.now()) {
  if (!accessToken) return null;
  const entry = inMemorySessionCache.get(accessToken);
  if (!entry) return null;
  if (nowMs >= entry.expiresAtMs) {
    inMemorySessionCache.delete(accessToken);
    return null;
  }
  const jwtExp = extractJwtExpSeconds(accessToken);
  if (jwtExp && Math.floor(nowMs / 1000) >= jwtExp) {
    inMemorySessionCache.delete(accessToken);
    return null;
  }
  return entry.session;
}

export function setInMemoryAdminSession(
  accessToken,
  session,
  { nowMs = Date.now(), ttlSeconds = ADMIN_SESSION_CACHE_TTL_SECONDS } = {}
) {
  if (!accessToken || !session || session.status !== 'authorized') return;
  const ttlMs = Math.max(1000, Number(ttlSeconds) * 1000);
  const jwtExp = extractJwtExpSeconds(accessToken);
  const expiresAtMs = jwtExp ? Math.min(nowMs + ttlMs, jwtExp * 1000) : nowMs + ttlMs;
  if (expiresAtMs <= nowMs) return;

  if (inMemorySessionCache.size >= MAX_IN_MEMORY_ENTRIES) {
    const oldestKey = inMemorySessionCache.keys().next().value;
    if (oldestKey) inMemorySessionCache.delete(oldestKey);
  }
  inMemorySessionCache.set(accessToken, { session, expiresAtMs });
}

export function invalidateInMemoryAdminSessions({ accessToken = null, userId = null } = {}) {
  if (accessToken) {
    inMemorySessionCache.delete(accessToken);
  }
  if (userId) {
    for (const [tok, entry] of inMemorySessionCache.entries()) {
      if (entry?.session?.userId === userId) {
        inMemorySessionCache.delete(tok);
      }
    }
  }
}

export function clearAllInMemoryAdminSessions() {
  inMemorySessionCache.clear();
}
