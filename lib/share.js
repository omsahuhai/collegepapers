import { SITE_ORIGIN } from './seo/shared.mjs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_REGEX = /^(?:(p)_)?([A-Za-z0-9_-]{22})$/;

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==';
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

/**
 * Losslessly encodes a paper UUID (plus 'p_' prefix for private category)
 * into a compact 22–24 char URL-safe share token.
 */
export function encodePaperShareToken(paperId, category = 'regular') {
  const raw = String(paperId || '').trim();
  if (!UUID_REGEX.test(raw)) return null;
  const hex = raw.replace(/-/g, '').toLowerCase();
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  const body = bytesToBase64Url(bytes);
  return String(category || '').toLowerCase() === 'private' ? `p_${body}` : body;
}

/**
 * Decodes a compact share token back into { paperId, category } or null.
 */
export function decodePaperShareToken(token) {
  const match = TOKEN_REGEX.exec(String(token || '').trim());
  if (!match) return null;
  const category = match[1] === 'p' ? 'private' : 'regular';
  const bytes = base64UrlToBytes(match[2]);
  if (bytes.length !== 16) return null;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const paperId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  if (!UUID_REGEX.test(paperId)) return null;
  return { paperId, category };
}

export function extractPaperYear(paper) {
  if (!paper) return '';
  return String(paper.examination_year || paper.examination_session?.match(/\d{4}/)?.[0] || '');
}

/**
 * Builds the in-app subject archive path with exam filters & category.
 * Omits redundant category=regular to keep links clean.
 */
export function buildPaperArchiveHref(paper, { includePaperRef = false } = {}) {
  if (
    !paper ||
    !paper.institution_code ||
    !paper.offering_code ||
    paper.semester_number == null ||
    !paper.subject_code
  ) {
    return '#';
  }
  const params = new URLSearchParams();
  if (paper.exam_type) params.set('type', paper.exam_type);
  const year = extractPaperYear(paper);
  if (year) params.set('year', year);
  const category = String(paper._category || paper.student_category || 'regular').toLowerCase();
  if (category === 'private') {
    params.set('category', 'private');
  }
  if (includePaperRef && paper.id) {
    params.set('p', String(paper.id).slice(0, 8));
  }
  const qs = params.toString();
  const base = `/institutions/${encodeURIComponent(paper.institution_code)}/${encodeURIComponent(paper.offering_code)}/${Number(paper.semester_number)}/${encodeURIComponent(paper.subject_code)}`;
  return qs ? `${base}?${qs}` : base;
}

/**
 * Builds the shortest clean share URL preserving the exact paper, offering context,
 * exam filters, and student category. Falls back cleanly if ID is absent.
 */
export function buildPaperShareUrl(paper, { origin = null } = {}) {
  const resolvedOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : SITE_ORIGIN);

  const category = String(paper?._category || paper?.student_category || 'regular').toLowerCase();
  const token = encodePaperShareToken(paper?.id, category);

  if (token) {
    const params = new URLSearchParams();
    const institutionCode = String(paper?.institution_code || '').trim();
    const offeringCode = String(paper?.offering_code || '').trim();
    if (institutionCode) params.set('i', institutionCode);
    if (offeringCode) params.set('o', offeringCode);
    const qs = params.toString();
    return `${resolvedOrigin}/p/${token}${qs ? `?${qs}` : ''}`;
  }

  const archiveHref = buildPaperArchiveHref(paper);
  if (archiveHref !== '#') {
    return `${resolvedOrigin}${archiveHref}`;
  }

  if (typeof window !== 'undefined' && window.location?.href) {
    return window.location.href;
  }

  return resolvedOrigin;
}

/**
 * Concise 1-line share payload for Web Share API so WhatsApp / Telegram get
 * crisp context alongside the short URL and brand Open Graph card.
 */
export function buildPaperSharePayload(paper, { origin = null } = {}) {
  const url = buildPaperShareUrl(paper, { origin });
  const subject = String(paper?.subject_name || 'Question Paper').trim();
  const examType = String(paper?.exam_type || '').trim();
  const qualifier = String(paper?.examination_session || extractPaperYear(paper) || '').trim();
  const title = qualifier ? `${subject} (${qualifier}) · CollegePapers` : `${subject} · CollegePapers`;
  const details = [examType, qualifier].filter(Boolean).join(' · ');
  const text = details ? `${subject} (${details})` : subject;
  return { title, text, url };
}

export async function sharePaperLink(paper, { onCopied, onError } = {}) {
  if (!paper) return false;
  const { title, text, url } = buildPaperSharePayload(paper);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') {
        return false;
      }
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    if (typeof onCopied === 'function') onCopied(url);
    return true;
  } catch (err) {
    if (typeof onError === 'function') onError(err);
    else console.error('Failed to copy link:', err);
    return false;
  }
}
