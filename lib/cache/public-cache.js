import 'server-only';

export const PUBLIC_CATALOGUE_TAG = 'public-catalogue';
export const FEATURE_FLAGS_TAG = 'feature-flags';
export const SITEMAP_TAG = 'sitemap';

const SITEMAP_INVALIDATORS_KEY = '__cpSitemapCacheInvalidators';

function getSitemapInvalidators() {
  if (!globalThis[SITEMAP_INVALIDATORS_KEY]) {
    globalThis[SITEMAP_INVALIDATORS_KEY] = new Set();
  }
  return globalThis[SITEMAP_INVALIDATORS_KEY];
}

export function registerSitemapCacheInvalidator(fn) {
  if (typeof fn === 'function') {
    getSitemapInvalidators().add(fn);
  }
}

function invalidateRegisteredSitemapCaches() {
  for (const fn of getSitemapInvalidators()) {
    try {
      fn();
    } catch {
      // Ignore invalidator cleanup errors during shutdown/test teardown.
    }
  }
}

function isMissingNextCacheStoreError(error) {
  const msg = String(error?.message || '');
  return (
    msg.includes('incrementalCache missing') ||
    msg.includes('static generation store missing') ||
    msg.includes('AsyncLocalStorage')
  );
}

/**
 * Runs a public JSON-serializable loader inside Next.js `unstable_cache` when
 * a Next.js cache store is active, falling back cleanly in standalone Node scripts/tests.
 * Errors thrown by `fn` propagate without being cached.
 */
export async function runWithPublicDataCache(
  keyParts,
  tags,
  revalidateSeconds,
  fn,
  args = []
) {
  let unstableCache;
  try {
    ({ unstable_cache: unstableCache } = await import('next/cache'));
  } catch {
    return fn(...args);
  }

  if (typeof unstableCache !== 'function') {
    return fn(...args);
  }

  const normalizedKeyParts = Array.isArray(keyParts)
    ? keyParts.map((part) => String(part ?? ''))
    : [String(keyParts ?? '')];

  try {
    const cached = unstableCache(fn, normalizedKeyParts, {
      tags: Array.isArray(tags) ? tags : [],
      revalidate: revalidateSeconds,
    });
    return await cached(...args);
  } catch (error) {
    if (isMissingNextCacheStoreError(error)) {
      return fn(...args);
    }
    throw error;
  }
}

/**
 * Invalidates in-memory sitemap cache and Next.js Data Cache / route tags
 * for all public catalogue routes (and feature flags when requested).
 */
export async function revalidatePublicCatalogue({ includeFeatureFlags = false } = {}) {
  invalidateRegisteredSitemapCaches();
  try {
    const { revalidatePath, revalidateTag } = await import('next/cache');
    revalidatePath('/', 'page');
    revalidatePath('/institutions/[institution]', 'layout');
    revalidateTag(PUBLIC_CATALOGUE_TAG, { expire: 0 });
    revalidateTag(SITEMAP_TAG, { expire: 0 });
    if (includeFeatureFlags) {
      revalidateTag(FEATURE_FLAGS_TAG, { expire: 0 });
    }
  } catch {
    // No-op when invoked from standalone Node scripts outside the Next.js server runtime.
  }
}
