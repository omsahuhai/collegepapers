import { CODE_REGEX } from '../validation.js';

export const INSTITUTION_LOGOS_BUCKET = 'institution-logos';
export const MAX_INSTITUTION_LOGO_BYTES = 51200; // 50 KiB = 50 * 1024 bytes
export const ALLOWED_INSTITUTION_LOGO_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
];
export const INSTITUTION_LOGO_EXT_BY_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const SAFE_OBJECT_FILENAME_REGEX = /^[a-z0-9][a-z0-9._-]*$/i;

function toUint8Array(input) {
  if (!input) return null;
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return null;
}

function normalizeDeclaredMimeType(declaredMimeType) {
  if (typeof declaredMimeType !== 'string') return '';
  const base = declaredMimeType.split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return base;
}

/**
 * Inspects binary magic bytes to identify PNG, JPEG, or WebP images only.
 * Rejects SVG, HTML/JS polyglots, PDF, GIF, and truncated/invalid files.
 */
export function detectInstitutionLogoFormat(bytes) {
  const view = toUint8Array(bytes);
  if (!view || view.byteLength === 0) {
    return {
      ok: false,
      error: 'Unsupported or invalid image file. Only valid PNG, JPEG, or WebP images are allowed.',
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    view.byteLength >= 8 &&
    view[0] === 0x89 &&
    view[1] === 0x50 &&
    view[2] === 0x4e &&
    view[3] === 0x47 &&
    view[4] === 0x0d &&
    view[5] === 0x0a &&
    view[6] === 0x1a &&
    view[7] === 0x0a
  ) {
    return { ok: true, mimeType: 'image/png', ext: 'png' };
  }

  // JPEG: FF D8 FF
  if (
    view.byteLength >= 3 &&
    view[0] === 0xff &&
    view[1] === 0xd8 &&
    view[2] === 0xff
  ) {
    return { ok: true, mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // WebP: RIFF....WEBP
  if (
    view.byteLength >= 12 &&
    view[0] === 0x52 &&
    view[1] === 0x49 &&
    view[2] === 0x46 &&
    view[3] === 0x46 &&
    view[8] === 0x57 &&
    view[9] === 0x45 &&
    view[10] === 0x42 &&
    view[11] === 0x50
  ) {
    return { ok: true, mimeType: 'image/webp', ext: 'webp' };
  }

  return {
    ok: false,
    error: 'Unsupported or invalid image file. Only valid PNG, JPEG, or WebP images are allowed.',
  };
}

/**
 * Validates raw image bytes against the strict 50 KiB (51,200 byte) limit,
 * magic-byte format (PNG/JPEG/WebP), and declared MIME consistency.
 */
export function validateInstitutionLogoBuffer({
  bytes,
  declaredMimeType = '',
  maxBytes = MAX_INSTITUTION_LOGO_BYTES,
} = {}) {
  const view = toUint8Array(bytes);
  if (!view || view.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Uploaded logo file is empty (0 bytes).',
    };
  }

  if (view.byteLength > maxBytes) {
    return {
      ok: false,
      status: 400,
      error: 'Logo file exceeds the strict 50 KiB (51,200 bytes) maximum without compression.',
    };
  }

  const normalizedDeclared = normalizeDeclaredMimeType(declaredMimeType);
  if (normalizedDeclared === 'image/svg+xml') {
    return {
      ok: false,
      status: 400,
      error: 'SVG images are not allowed. Only valid PNG, JPEG, or WebP images are permitted.',
    };
  }

  const detected = detectInstitutionLogoFormat(view);
  if (!detected.ok) {
    return {
      ok: false,
      status: 400,
      error: detected.error,
    };
  }

  if (
    normalizedDeclared &&
    normalizedDeclared !== 'application/octet-stream' &&
    normalizedDeclared !== detected.mimeType
  ) {
    return {
      ok: false,
      status: 400,
      error: `Declared file type (${normalizedDeclared}) does not match actual image format (${detected.mimeType}).`,
    };
  }

  return {
    ok: true,
    mimeType: detected.mimeType,
    ext: detected.ext,
    sizeBytes: view.byteLength,
  };
}

/**
 * Builds the canonical object path `<institution-code>/<uuid>.<ext>` inside institution-logos.
 */
export function buildInstitutionLogoObjectPath(institutionCode, uuid, ext) {
  const normalizedCode =
    typeof institutionCode === 'string' ? institutionCode.trim().toLowerCase() : '';
  if (!normalizedCode || !CODE_REGEX.test(normalizedCode)) {
    throw new Error('Invalid institution code for logo storage path.');
  }

  const cleanUuid = typeof uuid === 'string' ? uuid.trim() : '';
  if (!cleanUuid || cleanUuid.includes('/') || cleanUuid.includes('\\') || cleanUuid.includes('..')) {
    throw new Error('Invalid UUID segment for logo storage path.');
  }

  const cleanExt = typeof ext === 'string' ? ext.trim().toLowerCase() : '';
  if (!Object.values(INSTITUTION_LOGO_EXT_BY_MIME).includes(cleanExt)) {
    throw new Error('Unsupported file extension for logo storage path.');
  }

  return `${normalizedCode}/${cleanUuid}.${cleanExt}`;
}

/**
 * Builds the public Storage object URL for a managed object in `institution-logos`.
 */
export function buildInstitutionLogoPublicUrl(supabaseUrl, objectPath) {
  const base = typeof supabaseUrl === 'string' ? supabaseUrl.trim().replace(/\/+$/, '') : '';
  if (!base) {
    throw new Error('Missing Supabase URL base for logo public URL.');
  }
  const cleanPath = typeof objectPath === 'string' ? objectPath.trim().replace(/^\/+/, '') : '';
  if (!cleanPath || cleanPath.includes('..') || cleanPath.includes('\\')) {
    throw new Error('Invalid logo object path.');
  }
  return `${base}/storage/v1/object/public/${INSTITUTION_LOGOS_BUCKET}/${cleanPath}`;
}

/**
 * Extracts `<institution-code>/<filename>` ONLY if `logoUrl` points to a managed
 * public object in `${supabaseUrl}/storage/v1/object/public/institution-logos/...`.
 * Returns `null` for external URLs, cross-origin URLs, other buckets, query/hash, or traversal.
 */
export function extractManagedLogoObjectPath(logoUrl, supabaseUrl) {
  if (typeof logoUrl !== 'string' || typeof supabaseUrl !== 'string') return null;
  const trimmedLogo = logoUrl.trim();
  const trimmedBase = supabaseUrl.trim();
  if (!trimmedLogo || !trimmedBase) return null;

  if (
    trimmedLogo.includes('\\') ||
    trimmedLogo.includes('..') ||
    /%2e%2e/i.test(trimmedLogo) ||
    /%5c/i.test(trimmedLogo)
  ) {
    return null;
  }

  let parsedLogo;
  let parsedBase;
  try {
    parsedLogo = new URL(trimmedLogo);
    parsedBase = new URL(trimmedBase);
  } catch {
    return null;
  }

  if (parsedLogo.origin.toLowerCase() !== parsedBase.origin.toLowerCase()) {
    return null;
  }
  if (parsedLogo.search !== '' || parsedLogo.hash !== '') {
    return null;
  }

  const prefix = `/storage/v1/object/public/${INSTITUTION_LOGOS_BUCKET}/`;
  if (!parsedLogo.pathname.startsWith(prefix)) {
    return null;
  }

  const rawRelative = parsedLogo.pathname.slice(prefix.length);
  if (!rawRelative) return null;

  let decodedRelative;
  try {
    decodedRelative = decodeURIComponent(rawRelative);
  } catch {
    return null;
  }

  if (
    decodedRelative.includes('\\') ||
    decodedRelative.includes('..') ||
    decodedRelative.startsWith('/') ||
    decodedRelative.endsWith('/')
  ) {
    return null;
  }

  const segments = decodedRelative.split('/');
  if (segments.length !== 2) return null;

  const [codeSegment, fileSegment] = segments;
  if (!CODE_REGEX.test(codeSegment)) return null;
  if (!fileSegment || fileSegment === '.' || fileSegment === '..') return null;
  if (!SAFE_OBJECT_FILENAME_REGEX.test(fileSegment)) return null;

  return `${codeSegment}/${fileSegment}`;
}

/**
 * Validates a direct `logo_url` field passed to POST/PATCH /api/admin/institutions.
 * Allows null/empty (normalized to null), managed institution-logos URLs, or valid https:// URLs.
 */
export function validateInstitutionLogoUrlInput(rawLogoUrl, supabaseUrl = '') {
  if (rawLogoUrl === null || rawLogoUrl === undefined) {
    return { ok: true, value: null };
  }
  if (typeof rawLogoUrl !== 'string') {
    return { ok: false, error: "Field 'logo_url' must be a string or null." };
  }

  const trimmed = rawLogoUrl.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }

  if (trimmed.length > 2048) {
    return { ok: false, error: "Field 'logo_url' exceeds the 2048-character limit." };
  }

  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    return {
      ok: false,
      error: "Field 'logo_url' must not contain whitespace or control characters.",
    };
  }

  if (supabaseUrl && extractManagedLogoObjectPath(trimmed, supabaseUrl) !== null) {
    return { ok: true, value: trimmed };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "Field 'logo_url' must be a valid https:// URL or a managed logo URL.",
    };
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    return {
      ok: false,
      error: "Field 'logo_url' must use https:// (data:, javascript:, and http:// URLs are not allowed).",
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Computes a strictly square (1:1) source rectangle in integer natural pixels
 * clamped inside [0..naturalWidth, 0..naturalHeight] for native-resolution Canvas crop.
 */
export function computeSquareCropSourceRect({
  naturalWidth,
  naturalHeight,
  zoom = 1,
  offsetXRatio = 0,
  offsetYRatio = 0,
}) {
  const w = Math.floor(Number(naturalWidth));
  const h = Math.floor(Number(naturalHeight));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
    throw new Error('Image dimensions must be positive integers.');
  }

  const rawZoom = Number(zoom);
  const clampedZoom = Number.isFinite(rawZoom) ? Math.max(1, Math.min(4, rawZoom)) : 1;

  const baseSize = Math.min(w, h);
  const size = Math.max(1, Math.min(baseSize, Math.floor(baseSize / clampedZoom)));

  const maxOffsetX = w - size;
  const maxOffsetY = h - size;

  const rawOx = Number(offsetXRatio);
  const rawOy = Number(offsetYRatio);
  const ox = Number.isFinite(rawOx) ? Math.max(-1, Math.min(1, rawOx)) : 0;
  const oy = Number.isFinite(rawOy) ? Math.max(-1, Math.min(1, rawOy)) : 0;

  const sx = Math.max(0, Math.min(maxOffsetX, Math.round(((ox + 1) / 2) * maxOffsetX)));
  const sy = Math.max(0, Math.min(maxOffsetY, Math.round(((oy + 1) / 2) * maxOffsetY)));

  return { sx, sy, size };
}
