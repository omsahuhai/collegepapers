import { SITE_ORIGIN } from './shared.mjs';

export const DEFAULT_SITEMAP_PAGE_SIZE = 45000;
export const MAX_SITEMAP_XML_BYTES = 45 * 1024 * 1024;
export const MAX_TOTAL_SITEMAP_LOCATIONS = 500000;

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';
const URLSET_OPEN = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
const URLSET_CLOSE = '</urlset>';
const URLSET_BASE_BYTES = new TextEncoder().encode(XML_HEADER + URLSET_OPEN + URLSET_CLOSE).length;
const textEncoder = new TextEncoder();

export function getConfiguredSitemapPageSize(env = process.env) {
  const raw = env?.SITEMAP_MAX_URLS;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return DEFAULT_SITEMAP_PAGE_SIZE;
  }
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= DEFAULT_SITEMAP_PAGE_SIZE) {
    return parsed;
  }
  return DEFAULT_SITEMAP_PAGE_SIZE;
}

export function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;',
  })[char]);
}

export function buildUrlsetXml(urls = []) {
  return (
    XML_HEADER +
    URLSET_OPEN +
    urls.map((url) => `<url><loc>${escapeXml(url)}</loc></url>`).join('') +
    URLSET_CLOSE
  );
}

export function buildSitemapIndexXml(chunkCount, origin = SITE_ORIGIN) {
  const entries = [];
  for (let i = 1; i <= chunkCount; i += 1) {
    entries.push(`<sitemap><loc>${escapeXml(`${origin}/sitemap/${i}.xml`)}</loc></sitemap>`);
  }
  return (
    XML_HEADER +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    entries.join('') +
    '</sitemapindex>'
  );
}

export function partitionSitemapLocations(
  locations = [],
  pageSize = DEFAULT_SITEMAP_PAGE_SIZE,
  maxBytes = MAX_SITEMAP_XML_BYTES
) {
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new Error('pageSize must be a positive integer');
  }
  if (!Number.isInteger(maxBytes) || maxBytes <= URLSET_BASE_BYTES) {
    throw new Error('maxBytes must exceed base XML envelope size');
  }
  if (!Array.isArray(locations) || locations.length === 0) {
    return [];
  }

  const chunks = [];
  let currentChunk = [];
  let currentBytes = URLSET_BASE_BYTES;

  for (const url of locations) {
    const entryXml = `<url><loc>${escapeXml(url)}</loc></url>`;
    const entryBytes = textEncoder.encode(entryXml).length;
    if (URLSET_BASE_BYTES + entryBytes > maxBytes) {
      throw new Error('Single sitemap entry exceeds maximum XML size');
    }

    if (
      currentChunk.length > 0 &&
      (currentChunk.length >= pageSize || currentBytes + entryBytes > maxBytes)
    ) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = URLSET_BASE_BYTES;
    }

    currentChunk.push(url);
    currentBytes += entryBytes;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }
  return chunks;
}

export function resolveSitemapXmlResponse({
  locations = [],
  segment = null,
  pageSize = DEFAULT_SITEMAP_PAGE_SIZE,
  maxBytes = MAX_SITEMAP_XML_BYTES,
  origin = SITE_ORIGIN,
} = {}) {
  const chunks = partitionSitemapLocations(locations, pageSize, maxBytes);

  if (segment === null || segment === undefined) {
    if (chunks.length <= 1) {
      return { kind: 'urlset', xml: buildUrlsetXml(chunks[0] || []) };
    }
    return { kind: 'sitemapindex', xml: buildSitemapIndexXml(chunks.length, origin) };
  }

  const match = String(segment).match(/^([1-9]\d*)\.xml$/);
  if (!match) {
    return { kind: 'not_found', xml: null };
  }
  const index = Number(match[1]);
  if (chunks.length <= 1 || !Number.isInteger(index) || index < 1 || index > chunks.length) {
    return { kind: 'not_found', xml: null };
  }

  return { kind: 'urlset', xml: buildUrlsetXml(chunks[index - 1]) };
}
