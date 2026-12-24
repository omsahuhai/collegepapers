import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'saved_pyqs';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Bookmark shape v3 (Task 6.3+):
 * {
 *   _v: 3,                      // version marker — older entries are migrated
 *   id: string,                 // paper UUID
 *   institution_id: string,     // conducting institution UUID
 *   institution_code: string,   // e.g. 'SAGEMMC' — for URL reconstruction
 *   offering_id: string,        // course offering UUID
 *   offering_code: string,      // e.g. 'bca-2024' — for URL reconstruction
 *   semester_number: number,    // e.g. 1
 *   subject_code: string,       // e.g. 'CS101' or 'CS102L' — for URL reconstruction
 *   subject_name: string,       // display
 *   examination_session: string,// display
 *   examination_year: number,   // display
 *   exam_type: string,          // display
 *   curriculum_scheme: string,  // display
 *   file_size_bytes: number,    // display
 *   download_url: string,       // /api/download?id=...&institution=...
 *   _unavailable: boolean,      // set by migration adapter when paper can't be resolved
 * }
 *
 * Legacy shape v1 (pre-Task-6.3) lacked _v, institution_code, offering_code,
 * semester_number, and had a file_path field instead.
 */

function isLegacyEntry(p) {
  if (!p || typeof p !== 'object') return false;
  // Any entry missing the new required URL fields is considered legacy
  return !p._v || p._v < 3;
}

/**
 * One-time migration adapter. For each legacy entry, calls GET /api/papers/by-id
 * to resolve it to the new shape. Temporary failures leave the legacy entry
 * retryable. Only a confirmed unavailable paper is permanently marked.
 *
 * Always respects publication and visibility rules — never bypasses them.
 */
async function migrateLegacyEntries(entries) {
  const results = await Promise.all(
    entries.map(async (entry) => {
      if (!isLegacyEntry(entry)) return entry; // already v3
      // If no id or old id format is not a UUID, mark unavailable without hitting the API
      if (!entry.id || !UUID_REGEX.test(String(entry.id))) {
        return { ...entry, _v: 3, _unavailable: true };
      }

      try {
        const query = new URLSearchParams({ id: entry.id });
        if (entry.institution_code) query.set('i', entry.institution_code);
        if (entry.offering_code) query.set('o', entry.offering_code);
        const res = await fetch(`/api/papers/by-id?${query}`, {
          cache: 'no-store',
        });
        const json = await res.json().catch(() => null);
        if (res.status === 404 && json?.found === false && json?.code === 'PAPER_UNAVAILABLE') {
          return { ...entry, _v: 3, _unavailable: true };
        }
        if (!res.ok || json?.found !== true || !json.paper || json.paper.id !== entry.id || !['main', 'atkt'].includes(json.paper.paper_variant)) return entry;
        // Successfully resolved — build full v3 shape
        return {
          _v: 3,
          id: json.paper.id,
          institution_id: json.paper.institution_id,
          institution_code: json.paper.institution_code,
          offering_id: json.paper.offering_id,
          offering_code: json.paper.offering_code,
          semester_number: json.paper.semester_number,
          period: json.paper.period,
          subject_code: json.paper.subject_code,
          // Prefer the existing display name from localStorage (may be more precise) over resolved name
          subject_name: entry.subject_name || json.paper.subject_name,
          examination_session: entry.examination_session || json.paper.examination_session,
          examination_year: json.paper.examination_year,
          exam_type: entry.exam_type || json.paper.exam_type,
          curriculum_scheme: entry.curriculum_scheme || json.paper.curriculum_scheme,
          file_size_bytes: entry.file_size_bytes || json.paper.file_size_bytes,
          download_url: json.paper.download_url,
          paper_variant: json.paper.paper_variant,
          _unavailable: false,
        };
      } catch {
        return entry;
      }
    })
  );
  return results;
}

export function useBookmarks() {
  const [savedPapers, setSavedPapers] = useState([]);

  const loadSavedPapers = useCallback(async () => {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) {
        setSavedPapers([]);
        return;
      }
      const parsed = JSON.parse(stored);
      const list = Array.isArray(parsed) ? parsed : [];
      const displayList = (items) => items.map((entry) =>
        isLegacyEntry(entry) && (!entry._v || entry._v < 2) ? { ...entry, _unavailable: true } : entry
      );
      setSavedPapers(displayList(list));

      // Check if any entries need migration
      const hasLegacy = list.some(isLegacyEntry);
      if (hasLegacy) {
        // Run migration; don't await in the initial sync path — do it async
        const migrated = await migrateLegacyEntries(list);
        // An edit made while the request was pending must win over this result.
        if (localStorage.getItem(STORAGE_KEY) !== stored) {
          await loadSavedPapers();
          return;
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        setSavedPapers(displayList(migrated));
      }
    } catch (e) {
      console.error('Failed to load bookmarks:', e);
      setSavedPapers([]);
    }
  }, []);

  useEffect(() => {
    loadSavedPapers();

    const handleStorageChange = (e) => {
      if (e.key === STORAGE_KEY || !e.key) {
        loadSavedPapers();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('bookmarkUpdated', loadSavedPapers);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('bookmarkUpdated', loadSavedPapers);
    };
  }, [loadSavedPapers]);

  /**
   * toggleSave now accepts the full paper object as returned by /api/papers/list,
   * which already carries download_url and all display fields.
   * We persist a stable v3 shape (no legacy file_path dependency).
   */
  const toggleSave = useCallback((paper) => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      let list = [];
      if (stored) {
        const parsed = JSON.parse(stored);
        list = Array.isArray(parsed) ? parsed : [];
      }

      if (list.some((p) => p?.id === paper.id)) {
        list = list.filter((p) => p?.id !== paper.id);
      } else {
        // Build the stable v3 shape from the paper object returned by /api/papers/list
        // The page URL context fields come from paper._nav (injected by page.js) or paper itself
        const v3Entry = {
          _v: 3,
          id: paper.id,
          institution_id: paper.institution_id || null,
          institution_code: paper.institution_code || null,
          offering_id: paper.offering_id || null,
          offering_code: paper.offering_code || null,
          semester_number: paper.semester_number != null ? paper.semester_number : null,
          period: paper.period,
          subject_code: paper.subject_code || null,
          subject_name: paper.subject_name || 'Question Paper',
          examination_session: paper.examination_session || null,
          examination_year: paper.examination_year || null,
          exam_type: paper.exam_type || null,
          curriculum_scheme: paper.curriculum_scheme || null,
          file_size_bytes: paper.file_size_bytes || null,
          download_url: paper.download_url || null,
          paper_variant: paper.paper_variant,
          _unavailable: false,
        };
        list.push(v3Entry);
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      window.dispatchEvent(new Event('bookmarkUpdated'));
    } catch (e) {
      console.error('Error toggling bookmark:', e);
    }
  }, []);

  const removeBookmark = useCallback((id) => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) : [];
      const updated = (Array.isArray(parsed) ? parsed : []).filter((p) => p?.id !== id);
      setSavedPapers(updated);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event('bookmarkUpdated'));
    } catch (e) {
      console.error('Failed to remove bookmark:', e);
    }
  }, []);

  const clearAll = useCallback(() => {
    try {
      setSavedPapers([]);
      localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event('bookmarkUpdated'));
    } catch (e) {
      console.error('Failed to clear bookmarks:', e);
    }
  }, []);

  const isSaved = useCallback((id) => {
    return savedPapers.some((p) => p?.id === id);
  }, [savedPapers]);

  return {
    savedPapers,
    toggleSave,
    removeBookmark,
    clearAll,
    isSaved,
  };
}
