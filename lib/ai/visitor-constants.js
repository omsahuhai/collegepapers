import crypto from 'node:crypto';

export const GUEST_DAILY_TOKEN_LIMIT = 300;
export const AUTHENTICATED_DAILY_TOKEN_LIMIT = 900;
export const VISITOR_COOKIE_NAME = 'cp_visitor_id';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function computeSaltedIpHash(ip, salt) {
  const cleanIp = typeof ip === 'string' ? ip.trim() : '';
  const cleanSalt = typeof salt === 'string' ? salt.trim() : '';
  if (!cleanIp || !cleanSalt) return null;
  return crypto.createHmac('sha256', cleanSalt).update(cleanIp).digest('hex');
}
