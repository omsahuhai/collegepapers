import 'server-only';
import { registerSitemapCacheInvalidator } from '../cache/public-cache.js';
import { discoverEligibleCatalogue } from './discovery.js';
import {
  DEFAULT_SITEMAP_PAGE_SIZE,
  MAX_SITEMAP_XML_BYTES,
  MAX_TOTAL_SITEMAP_LOCATIONS,
  buildSitemapIndexXml,
  buildUrlsetXml,
  escapeXml,
  getConfiguredSitemapPageSize,
  partitionSitemapLocations,
  resolveSitemapXmlResponse,
} from './sitemap-xml.mjs';

export {
  DEFAULT_SITEMAP_PAGE_SIZE,
  MAX_SITEMAP_XML_BYTES,
  MAX_TOTAL_SITEMAP_LOCATIONS,
  buildSitemapIndexXml,
  buildUrlsetXml,
  escapeXml,
  getConfiguredSitemapPageSize,
  partitionSitemapLocations,
  resolveSitemapXmlResponse,
};

export const SITEMAP_CACHE_TTL_MS = 60_000;
export const MAX_SITEMAP_CACHE_HOSTS = 4;

const SITEMAP_CACHE_STATE_KEY = '__cpPublicSitemapCacheState';

function getSitemapCacheState() {
  if (!globalThis[SITEMAP_CACHE_STATE_KEY]) {
    globalThis[SITEMAP_CACHE_STATE_KEY] = {
      cacheByHost: new Map(),
      inFlightByHost: new Map(),
      generation: 0,
    };
  }
  return globalThis[SITEMAP_CACHE_STATE_KEY];
}

export function normalizeSitemapHostKey(host) {
  const normalized = String(host || '')
    .trim()
    .toLowerCase()
    .replace(/:443$/, '');
  return normalized || null;
}

export function invalidateSitemapCache() {
  const state = getSitemapCacheState();
  state.cacheByHost.clear();
  state.generation += 1;
}

registerSitemapCacheInvalidator(invalidateSitemapCache);

async function computeValidatedLocations() {
  const { locations } = await discoverEligibleCatalogue();
  if (locations.length > MAX_TOTAL_SITEMAP_LOCATIONS) {
    throw new Error('Sitemap exceeds supported size');
  }
  return locations;
}

/**
 * Returns eligible sitemap URLs using a bounded host-keyed 60s in-memory cache
 * with single-flight coalescing when a verified host key is provided.
 * Errors are never cached.
 */
export async function sitemapLocations({ host = null, bypassCache = false } = {}) {
  const hostKey = normalizeSitemapHostKey(host);
  if (bypassCache || !hostKey) {
    return computeValidatedLocations();
  }

  const state = getSitemapCacheState();
  const now = Date.now();
  const cached = state.cacheByHost.get(hostKey);
  if (cached && cached.expiresAt > now) {
    state.cacheByHost.delete(hostKey);
    state.cacheByHost.set(hostKey, cached);
    return cached.locations;
  }
  if (cached) {
    state.cacheByHost.delete(hostKey);
  }

  const existingInFlight = state.inFlightByHost.get(hostKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const startGen = state.generation;
  const promise = (async () => {
    try {
      const locations = await computeValidatedLocations();
      if (state.generation === startGen) {
        if (state.cacheByHost.has(hostKey)) {
          state.cacheByHost.delete(hostKey);
        }
        while (state.cacheByHost.size >= MAX_SITEMAP_CACHE_HOSTS) {
          const oldestKey = state.cacheByHost.keys().next().value;
          state.cacheByHost.delete(oldestKey);
        }
        state.cacheByHost.set(hostKey, {
          locations,
          expiresAt: Date.now() + SITEMAP_CACHE_TTL_MS,
        });
      }
      return locations;
    } finally {
      if (state.inFlightByHost.get(hostKey) === promise) {
        state.inFlightByHost.delete(hostKey);
      }
    }
  })();

  state.inFlightByHost.set(hostKey, promise);
  return promise;
}
