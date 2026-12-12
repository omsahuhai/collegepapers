import crypto from 'node:crypto';

export const TESTING_COOKIE = '__Host-cp_testing';
export const TESTING_TTL = 2 * 60 * 60;

export function createTestingCookie(secret, host, now = Date.now()) {
  if (!secret || !host) throw new Error('Testing mode is not configured.');
  const payload = Buffer.from(JSON.stringify({ host, exp: now + TESTING_TTL * 1000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return payload + '.' + signature;
}

export function verifyTestingCookie(value, secret, host, now = Date.now()) {
  if (!secret || !host || typeof value !== 'string') return false;
  const parts = value.split('.');
  if (parts.length !== 2) return false;
  const expected = crypto.createHmac('sha256', secret).update(parts[0]).digest();
  let actual;
  let payload;
  try {
    actual = Buffer.from(parts[1], 'base64url');
    payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return false;
  }
  return actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected) &&
    payload.host === host && Number.isFinite(payload.exp) &&
    payload.exp > now && payload.exp <= now + TESTING_TTL * 1000;
}
