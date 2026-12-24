import { periodStorageKey } from './academic-periods.mjs';
import { createHash } from 'node:crypto';
import { isPaperVariant } from './paper-variant.js';

/**
 * Normalizes a string into a URL-friendly slug.
 */
export function normalizeSlug(str = '') {
  return str
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_]/g, '')
    .replace(/-+/g, '-');
}

/**
 * Builds the canonical storage path according to ADR-01 and docs/database-v2/STORAGE.md:
 * question-papers/{authority-code}/{program-code}/{scheme-code}/semester-{n}/{subject-code}/{category}/{variant}/{session}/{assessment-code?}.pdf
 */
export function buildCanonicalStoragePath({
  authorityCode,
  programCode,
  schemeCode,
  semesterNumber,
  periodKind,
  subjectCode,
  categoryCode,
  paperVariant,
  session,
  assessmentCode = null,
}) {
  if (!isPaperVariant(paperVariant)) throw new TypeError('A valid paper variant is required.');
  const authSeg = normalizeSlug(authorityCode || 'univ');
  const progSeg = normalizeSlug(programCode || 'prog');
  const schemeSeg = normalizeSlug(schemeCode || 'scheme');
  const semSeg = periodStorageKey(periodKind, semesterNumber);
  const subjSeg = normalizeSlug(subjectCode || 'subject');
  const catSeg = (categoryCode || 'semester_exam').replaceAll('_', '-');
  const sessionSeg = normalizeSlug(session || 'archive');

  let filename;
  if (assessmentCode) {
    filename = `${sessionSeg}/${normalizeSlug(assessmentCode)}.pdf`;
  } else {
    filename = `${sessionSeg}.pdf`;
  }

  return `question-papers/${authSeg}/${progSeg}/${schemeSeg}/${semSeg}/${subjSeg}/${catSeg}/${paperVariant}/${filename}`;
}

export function normalizePaperSession(value) {
  return normalizeSlug(value).replace(/[-_]/g, '');
}

/** Stable reservation per variant, using the same destination hierarchy as finalization. */
export function buildPaperReservationId(bucket, details) {
  const reservationPath = buildCanonicalStoragePath({ ...details, session: normalizePaperSession(details.session) });
  const hash = createHash('sha256').update(`${bucket}/${reservationPath}`).digest('hex');
  return [hash.slice(0, 8), hash.slice(8, 12), `8${hash.slice(13, 16)}`, `8${hash.slice(17, 20)}`, hash.slice(20, 32)].join('-');
}

/** An unclassified older draft must be reviewed before creating either variant. */
export function findExistingPaperForVariant(rows, details) {
  return (rows || []).find(paper =>
    normalizePaperSession(paper.examination_session) === normalizePaperSession(details.session) &&
    (paper.paper_variant == null || paper.paper_variant === details.paperVariant)
  );
}
