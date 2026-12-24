import { resolveAcademicPeriod, subjectsInPeriod } from '../academic-periods.mjs';
export const SITE_ORIGIN = 'https://www.collegepapers.site';
export const SOCIAL_IMAGE_VERSION = '2';
export const SOCIAL_SHARE_IMAGE_URL = `${SITE_ORIGIN}/collegepapers-share.png?v=${SOCIAL_IMAGE_VERSION}`;

export function socialInstitutionLabel(institution) {
  const shortName = String(institution?.short_name || '').trim();
  const name = String(institution?.name || '').trim();
  return shortName || name;
}

export function socialProgramLabel(offering) {
  return String(
    offering?.academic_programs?.award_name ||
      offering?.display_name ||
      offering?.academic_programs?.name ||
      offering?.code ||
      ''
  ).trim();
}

export function searchProgramLabel(offering) {
  const award = String(offering?.academic_programs?.award_name || '').trim();
  const display = String(offering?.display_name || '').trim();
  const programName = String(offering?.academic_programs?.name || '').trim();
  const shortNames = {
    bca: 'BCA', bachelorofcomputerapplications: 'BCA',
    bcom: 'BCom', bachelorofcommerce: 'BCom',
    bsc: 'BSc', bachelorofscience: 'BSc',
  };
  const key = (value) => value.toLowerCase().replace(/[^a-z]/g, '');
  const normalizedAward = shortNames[key(award)] || award;
  if (!normalizedAward) return display || programName || offering?.code || '';
  const label = display || programName;
  if (label && shortNames[key(label)] === normalizedAward) return normalizedAward;
  if (label && /^(?:B\.?\s*(?:Sc|Com|CA)\b|Bachelor of (?:Science|Commerce|Computer Applications)\b)/i.test(label) &&
      key(label) !== key(award)) return label;
  if (display && programName && display !== programName && display !== award) return display;
  return normalizedAward;
}

export function buildOgImageUrl() {
  return SOCIAL_SHARE_IMAGE_URL;
}

export function buildPaperSocialCard({
  institution,
  offering,
  semesterNumber,
  periodLabel,
  subjectName,
  examType = '',
  sessionLabel = '',
  urlPath = null,
} = {}) {
  const semNum = Number(semesterNumber?.semester_number ?? semesterNumber);
  const courseShort = socialProgramLabel(offering);
  const instShort = socialInstitutionLabel(institution);
  const semText = periodLabel || (Number.isFinite(semNum) && semNum > 0 ? `Sem ${semNum}` : '');
  const cleanSubject = String(subjectName || 'Question Paper').trim();
  const courseSem = [courseShort, semText].filter(Boolean).join(' ');

  const title = courseSem ? `${cleanSubject} — ${courseSem}` : cleanSubject;
  const description =
    [examType, sessionLabel, instShort].filter(Boolean).join(' · ') ||
    'Previous year question papers on CollegePapers';

  return {
    title,
    description,
    url: urlPath ? absoluteUrl(urlPath) : undefined,
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: `${cleanSubject}${courseSem ? ` (${courseSem})` : ''} — CollegePapers`,
    },
  };
}

export function isPublicSearchHost(host, env = process.env) {
  if (env.VERCEL_ENV && env.VERCEL_ENV !== 'production') return false;
  if (env.NEXT_PUBLIC_COLLEGEPAPERS_ENV && env.NEXT_PUBLIC_COLLEGEPAPERS_ENV !== 'production') return false;
  const production = env.VERCEL_ENV === 'production' ||
    env.NEXT_PUBLIC_COLLEGEPAPERS_ENV === 'production';
  return production && /^www\.collegepapers\.site(?::443)?$/i.test(String(host || ''));
}

export function academicPath(institution, offering, semester, subject) {
  const segments = ['institutions', institution];
  if (offering != null) segments.push(offering);
  if (semester?.routeKey) segments.push(...semester.routeKey.split('/'));
  else if (semester != null) segments.push(String(Number(semester)));
  if (subject != null) segments.push(subject.subject_code || subject.subject_name);
  return '/' + segments.map((segment) => encodeURIComponent(segment)).join('/');
}

export function absoluteUrl(path) {
  return SITE_ORIGIN + path;
}

export function pageMetadata(title, description, path, social = null) {
  const url = absoluteUrl(path);
  const defaultImage = {
    url: buildOgImageUrl({ kind: 'site' }),
    width: 1200,
    height: 630,
    alt: 'CollegePapers — Real exam papers. Zero clutter.',
  };
  const socialTitle = social?.title || title;
  const socialDescription = social?.description || description;
  const socialUrl = social?.url || url;
  const socialImage = social?.image || defaultImage;

  const isNonProduction =
    process.env.VERCEL_ENV === 'preview' ||
    process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV === 'development';

  return {
    title,
    description,
    ...(isNonProduction ? { robots: { index: false, follow: false } } : {}),
    alternates: { canonical: url },
    openGraph: {
      title: socialTitle,
      description: socialDescription,
      url: socialUrl,
      siteName: 'CollegePapers',
      type: 'website',
      images: [socialImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description: socialDescription,
      images: [socialImage],
    },
  };
}

// Build the same first-match index used by direct links and sitemap discovery.
export function subjectLookup(subjects) {
  const index = new Map();
  for (const subject of subjects) {
    for (const slug of [subject.subject_code, subject.subject_name]) {
      if (slug && !index.has(slug)) index.set(slug, subject);
    }
  }
  return index;
}

function periodLookup(offering, semester) {
  const period = typeof semester === 'object' ? semester : resolveAcademicPeriod(offering, semester);
  return subjectLookup(subjectsInPeriod(offering, period));
}

export function findSubject(offering, semester, requested) {
  const lookup = periodLookup(offering, semester);
  const direct = lookup.get(requested);
  if (direct) return direct;
  try {
    return lookup.get(decodeURIComponent(requested || '')) || null;
  } catch {
    return null;
  }
}

// A dot segment is normalized by URL parsers before Next.js sees the route.
export function safeSubjectSlug(offering, semester, subject, lookup = periodLookup(offering, semester)) {
  for (const slug of [subject?.subject_code, subject?.subject_name]) {
    if (!slug || slug === '.' || slug === '..') continue;
    if (lookup.get(slug)?.id === subject.id) return slug;
  }
  return null;
}

export function formatInstitutionLocation(institution) {
  const seen = new Set();
  const parts = [];
  for (const raw of [institution?.district, institution?.state]) {
    const value = String(raw || '').trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(value);
  }
  return parts.join(', ');
}

export function institutionDisplayLabel(institution) {
  const name = String(institution?.name || '').trim();
  const shortName = String(institution?.short_name || '').trim();
  if (!name) return shortName;
  if (!shortName || shortName.toLowerCase() === name.toLowerCase()) {
    return name;
  }
  return `${name} (${shortName})`;
}

export function formatYearRange(years) {
  if (!years) return null;
  const unique = new Set();
  for (const raw of years) {
    const match = String(raw ?? '').match(/\b(19\d{2}|20\d{2})\b/);
    if (match) {
      unique.add(Number(match[1]));
    }
  }
  if (unique.size === 0) return null;
  const sorted = [...unique].sort((a, b) => a - b);
  if (sorted.length === 1) return String(sorted[0]);
  return `${sorted[0]}\u2013${sorted[sorted.length - 1]}`;
}

export function noIndexMetadata({ canonicalPath = null, title = null, description = null } = {}) {
  const metadata = {
    robots: { index: false, follow: false },
  };
  if (title) metadata.title = title;
  if (description) metadata.description = description;
  if (canonicalPath) {
    metadata.alternates = { canonical: absoluteUrl(canonicalPath) };
  }
  return metadata;
}

export function buildHomeMetadata(institutions = []) {
  const list = Array.isArray(institutions) ? institutions : [];
  const hasPrsuRaipur = list.some((inst) =>
    String(inst.short_name || '').trim().toUpperCase() === 'PRSU' &&
    String(inst.district || '').trim().toLowerCase() === 'raipur'
  );
  const locations = [...new Set(list.map(formatInstitutionLocation).filter(Boolean))];
  const title = hasPrsuRaipur
    ? 'PRSU & Raipur College Question Papers – Free PDFs'
    : 'Previous Year Question Papers – Free PDFs | CollegePapers';
  const description = hasPrsuRaipur
    ? 'Download real previous year and internal exam papers from your college. Clean PDFs, free access, no ads. Browse by course, semester and subject.'
    : `Find previous year question papers${locations.length ? ` in ${locations.slice(0, 2).join('; ')}` : ''}. Browse by college, course, semester and subject. Free PDF downloads.`;

  return pageMetadata(title, description, '/', {
    title: 'CollegePapers — Real Exam Papers, Zero Clutter',
    description: 'Student-built archive of previous year question papers. No ads inside PDFs.',
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: 'CollegePapers — Real exam papers. Zero clutter.',
    },
  });
}

export function buildCollegesMetadata(university, stats) {
  if (!university || !stats?.isEligible) {
    return noIndexMetadata();
  }
  const label = institutionDisplayLabel(university);
  const location = formatInstitutionLocation(university);
  const yearRange = formatYearRange(stats.years);
  const collegeCount = Number(stats.collegeCount || 0);
  const title = `${socialInstitutionLabel(university)} ${university.district || ''} Question Papers – Affiliated Colleges`.replace(/\s+/g, ' ');
  const description = `Find previous year question paper PDFs for ${label}${location ? ` in ${location}` : ''}${yearRange ? ` (${yearRange})` : ''}. Choose your college or campus to browse courses.`;

  const uniShort = socialInstitutionLabel(university);
  const collegeSummary = `${collegeCount} affiliated ${collegeCount === 1 ? 'college' : 'colleges'}`;
  const social = {
    title: `${uniShort} Affiliated Colleges — PYQs`,
    description: [collegeSummary, location || 'CollegePapers'].filter(Boolean).join(' · '),
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: `${uniShort} Affiliated Colleges — CollegePapers`,
    },
  };

  return pageMetadata(title, description, `${academicPath(university.code)}/colleges`, social);
}

export function buildInstitutionMetadata(institution, parentUniversity, stats) {
  if (!institution || !stats?.isEligible) {
    return noIndexMetadata();
  }
  const label = socialInstitutionLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats.years);
  const offeringCount = Number(stats.offeringCount || 0);
  const title = `${socialInstitutionLabel(institution)} Question Papers – Free PDFs`;
  const scope = parentUniversity ? `${label}, affiliated with ${socialInstitutionLabel(parentUniversity)}` : label;
  const description = `Find previous year question paper PDFs at ${scope}${location ? ` in ${location}` : ''}${yearRange ? ` (${yearRange})` : ''}. Choose a course for free downloads.`;

  const instShort = socialInstitutionLabel(institution);
  const parentShort = parentUniversity ? socialInstitutionLabel(parentUniversity) : '';
  const progSummary =
    offeringCount > 0
      ? `${offeringCount} ${offeringCount === 1 ? 'programme' : 'programmes'}`
      : 'Previous year papers';
  const social = {
    title: `${instShort} — Previous Year Papers`,
    description: [progSummary, parentShort || location || 'CollegePapers'].filter(Boolean).join(' · '),
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: `${instShort} — CollegePapers`,
    },
  };

  return pageMetadata(
    title,
    description,
    academicPath(institution.code),
    social
  );
}

export function buildOfferingMetadata(institution, offering, stats, parentUniversity = null) {
  if (!institution || !offering || !stats?.isEligible) {
    return noIndexMetadata();
  }
  const courseShort = socialProgramLabel(offering);
  const course = searchProgramLabel(offering);
  const instShort = socialInstitutionLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats.years);
  const semesterCount = Number(stats.semesterCount || 0);
  const mixedPeriods = offering.subjects?.some(subject => subject.semester?.period_kind && subject.semester.period_kind !== 'semester');
  const parent = parentUniversity ? `${socialInstitutionLabel(parentUniversity)} ` : '';
  const title = `${parent}${course} Question Papers – ${instShort}`;
  const description = `Download ${parent}${course} previous year question paper PDFs for ${instShort}${location ? ` in ${location}` : ''}${yearRange ? ` (${yearRange})` : ''}. Browse by ${mixedPeriods ? 'academic period' : 'semester'} and subject.`;

  const semText = mixedPeriods ? 'Browse question papers' : semesterCount > 0 ? `${semesterCount} ${semesterCount === 1 ? 'semester' : 'semesters'}` : 'Browse semesters';
  const social = {
    title: `${courseShort} Previous Year Papers — ${instShort}`,
    description: [semText, yearRange, instShort].filter(Boolean).join(' · '),
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: `${courseShort} Question Papers — ${instShort}`,
    },
  };

  return pageMetadata(
    title,
    description,
    academicPath(institution.code, offering.code),
    social
  );
}

function ordinal(number) {
  const lastTwo = number % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th');
  return `${number}${suffix}`;
}

export function buildSemesterMetadata(institution, offering, semesterNumber, stats, parentUniversity = null) {
  const semNum = Number(semesterNumber?.semester_number ?? semesterNumber);
  if (!institution || !offering || !Number.isFinite(semNum) || !stats?.isEligible) {
    return noIndexMetadata();
  }
  const courseShort = socialProgramLabel(offering);
  const course = searchProgramLabel(offering);
  const instShort = socialInstitutionLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats.years);
  const subjectCount = Number(stats.subjectCount || 0);
  const parent = parentUniversity ? `${socialInstitutionLabel(parentUniversity)} ` : '';
  const periodLabel = semesterNumber?.kind && semesterNumber.kind !== 'semester'
    ? semesterNumber.name : `${ordinal(semNum)} Semester`;
  const scope = semesterNumber?.routeKey?.startsWith('scheme/') ? ` · ${semesterNumber.schemeCode}` : '';
  const shortPeriod = semesterNumber?.kind && semesterNumber.kind !== 'semester'
    ? semesterNumber.name : `Sem ${semNum}`;
  const title = `${parent}${course} ${periodLabel} Question Papers – ${instShort}${scope}`;
  const description = `Find ${parent}${course} ${periodLabel} previous year papers at ${instShort}${location ? ` in ${location}` : ''}${yearRange ? ` (${yearRange})` : ''}. Choose a subject for free PDF downloads.`;

  const subText = subjectCount > 0 ? `${subjectCount} ${subjectCount === 1 ? 'subject' : 'subjects'}` : 'Subjects & PYQs';
  const social = {
    title: `${courseShort} ${shortPeriod} Question Papers — ${instShort}`,
    description: [subText, yearRange, instShort].filter(Boolean).join(' · '),
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: `${courseShort} ${periodLabel} Papers — ${instShort}`,
    },
  };

  return pageMetadata(
    title,
    description,
    academicPath(institution.code, offering.code, semesterNumber),
    social
  );
}

export function buildSubjectMetadata({
  institution,
  offering,
  parentUniversity = null,
  semesterNumber,
  subject,
  safeSlug,
  isEligible = false,
  summary = null,
  selectedPaper = null,
  filterType = '',
  filterYear = '',
  shareQueryUrl = null,
} = {}) {
  const semNum = Number(semesterNumber?.semester_number ?? semesterNumber);
  if (!institution || !offering || !subject || !safeSlug || !Number.isFinite(semNum) || !isEligible) {
    return noIndexMetadata();
  }

  const canonicalPath = academicPath(institution.code, offering.code, semesterNumber, {
    subject_code: safeSlug,
  });
  const course = searchProgramLabel(offering);
  const subjectLabel =
    subject.subject_code && subject.subject_code !== subject.subject_name
      ? `${subject.subject_name} (${subject.subject_code})`
      : subject.subject_name;
  const instShort = socialInstitutionLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(summary?.years);
  const examTypes = Array.isArray(summary?.examTypes) ? summary.examTypes.filter(Boolean) : [];
  const parent = parentUniversity ? `${socialInstitutionLabel(parentUniversity)} ` : '';
  const periodLabel = semesterNumber?.kind && semesterNumber.kind !== 'semester'
    ? semesterNumber.name : `Sem ${semNum}`;
  const scope = semesterNumber?.routeKey?.startsWith('scheme/') ? ` · ${semesterNumber.schemeCode}` : '';
  const title = `${subjectLabel} ${course} ${periodLabel} Papers – ${instShort}${scope}`;
  const examPart = examTypes.length ? ` ${examTypes.slice(0, 3).join(', ')}` : ' question';
  const internalNote = summary?.hasInternalExams && !examTypes.some((type) => /internal exam/i.test(type))
    ? ' (includes internal exams)' : '';
  const description = `Download ${subjectLabel}${examPart} papers${yearRange ? ` (${yearRange})` : ''} for ${parent}${course} ${periodLabel} at ${instShort}${location ? ` in ${location}` : ''}${internalNote}. Free PDFs.`;

  const resolvedExamType =
    (selectedPaper?.paper_variant === 'atkt' ? `ATKT ${selectedPaper.exam_type || 'Question Paper'}` : selectedPaper?.exam_type) ||
    filterType ||
    (examTypes.length === 1 ? examTypes[0] : 'Previous Year Papers');
  const resolvedSession =
    selectedPaper?.examination_session ||
    filterYear ||
    yearRange ||
    '';

  const social = buildPaperSocialCard({
    institution,
    offering,
    semesterNumber: semNum,
    periodLabel,
    subjectName: subject.subject_name,
    examType: resolvedExamType,
    sessionLabel: resolvedSession,
    urlPath: shareQueryUrl || canonicalPath,
  });

  return pageMetadata(title, description, canonicalPath, social);
}
