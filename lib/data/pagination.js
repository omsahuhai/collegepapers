export const DEFAULT_PAGE_SIZE = 1000;
export const DEFAULT_MAX_PAGES = 100;

/**
 * Fetches all rows from a PostgREST query using bounded `.range(from, to)` pagination.
 * Throws immediately on any query error or if `maxPages` is exhausted.
 */
export async function fetchAllPaginated(
  buildQuery,
  { pageSize = DEFAULT_PAGE_SIZE, maxPages = DEFAULT_MAX_PAGES, label = 'query' } = {}
) {
  if (typeof buildQuery !== 'function') {
    throw new Error(`${label}: buildQuery must be a function.`);
  }
  if (!Number.isInteger(pageSize) || pageSize <= 0) {
    throw new Error(`${label}: pageSize must be a positive integer.`);
  }
  if (!Number.isInteger(maxPages) || maxPages <= 0) {
    throw new Error(`${label}: maxPages must be a positive integer.`);
  }

  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = (page + 1) * pageSize - 1;
    const result = await buildQuery(from, to);

    if (result?.error) {
      if (result.error instanceof Error) {
        throw result.error;
      }
      throw new Error(result.error.message || `${label} query failed`);
    }

    const batch = Array.isArray(result?.data) ? result.data : [];
    rows.push(...batch);

    // Defensive exit for un-paginated test mocks that ignore `.range()` and return all rows at once.
    if (page === 0 && batch.length > pageSize) {
      if (rows.length > pageSize * maxPages) {
        throw new Error(`${label} exceeded maximum pagination bound (${maxPages} pages).`);
      }
      return rows;
    }

    if (batch.length < pageSize) {
      return rows;
    }
  }

  throw new Error(`${label} exceeded maximum pagination bound (${maxPages} pages).`);
}

/**
 * Splits an array into fixed-size chunks.
 */
export function chunkArray(items, chunkSize = 500) {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new Error('chunkSize must be a positive integer.');
  }
  const chunks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Maps over `items` with a bounded worker pool while preserving output order.
 */
export async function mapWithConcurrency(items, concurrency, mapper) {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (typeof mapper !== 'function') {
    throw new Error('mapper must be a function.');
  }

  const limit = Math.max(
    1,
    Math.min(items.length, Number.isInteger(concurrency) && concurrency > 0 ? concurrency : 1)
  );
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) return;
      results[current] = await mapper(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}
