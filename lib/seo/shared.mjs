export const SITE_ORIGIN = 'https://www.collegepapers.site';
export const SOCIAL_IMAGE_VERSION = '2';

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

export function buildOgImageUrl(params = {}) {
  const search = new URLSearchParams();
  const kind = params.kind || 'site';
  search.set('kind', kind);
  for (const key of ['subject', 'course', 'sem', 'exam', 'session', 'title', 'subtitle', 'eyebrow', 'college']) {
    const val = String(params[key] || '').trim();
    if (val) search.set(key, val);
  }
  search.set('v', SOCIAL_IMAGE_VERSION);
  return `${SITE_ORIGIN}/api/og?${search.toString()}`;
}

export function buildPaperSocialCard({
  institution,
  offering,
  semesterNumber,
  subjectName,
  examType = '',
  sessionLabel = '',
  urlPath = null,
} = {}) {
  const semNum = Number(semesterNumber);
  const courseShort = socialProgramLabel(offering);
  const instShort = socialInstitutionLabel(institution);
  const semText = Number.isFinite(semNum) && semNum > 0 ? `Sem ${semNum}` : '';
  const semFull = Number.isFinite(semNum) && semNum > 0 ? `Semester ${semNum}` : '';
  const cleanSubject = String(subjectName || 'Question Paper').trim();
  const courseSem = [courseShort, semText].filter(Boolean).join(' ');

  const title = courseSem ? `${cleanSubject} — ${courseSem}` : cleanSubject;
  const description =
    [examType, sessionLabel, instShort].filter(Boolean).join(' · ') ||
    'Previous year question papers on CollegePapers';

  const imageUrl = buildOgImageUrl({
    kind: 'paper',
    subject: cleanSubject,
    course: courseShort,
    sem: semFull,
    exam: examType,
    session: sessionLabel,
    college: instShort,
  });

  return {
    title,
    description,
    url: urlPath ? absoluteUrl(urlPath) : undefined,
    image: {
      url: imageUrl,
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
  if (semester != null) segments.push(String(Number(semester)));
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

export function findSubject(offering, semester, requested) {
  const subjects = (offering?.subjects || []).filter((subject) =>
    Number(subject.semester?.semester_number) === Number(semester)
  );
  const match = (value) => subjects.find((subject) =>
    subject.subject_code === value || subject.subject_name === value
  );
  const direct = match(requested || '');
  if (direct) return direct;
  try {
    return match(decodeURIComponent(requested || '')) || null;
  } catch {
    return null;
  }
}

// A dot segment is normalized by URL parsers before Next.js sees the route.
// A fallback name must resolve to the same subject in the route's catalogue order.
export function safeSubjectSlug(offering, semester, subject) {
  for (const slug of [subject?.subject_code, subject?.subject_name]) {
    if (!slug || slug === '.' || slug === '..') continue;
    if (findSubject(offering, semester, slug)?.id === subject.id) return slug;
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
  const uniqueLocations = [];
  const seenLocations = new Set();
  for (const inst of list) {
    const loc = formatInstitutionLocation(inst);
    if (!loc) continue;
    const key = loc.toLowerCase();
    if (seenLocations.has(key)) continue;
    seenLocations.add(key);
    uniqueLocations.push(loc);
  }

  const title = 'CollegePapers | Previous Year Question Papers';
  let description =
    'Find previous year question papers by institution, programme, semester and subject on CollegePapers.';

  if (list.length > 0) {
    const countLabel = `${list.length} active ${list.length === 1 ? 'institution' : 'institutions'}`;
    const locationPart =
      uniqueLocations.length > 0 ? ` including ${uniqueLocations.slice(0, 3).join('; ')}` : '';
    description = `Browse previous year question papers across ${countLabel}${locationPart} by programme, semester, and subject on CollegePapers.`;
  }

  const socialCollege = uniqueLocations.length > 0 ? uniqueLocations.slice(0, 2).join(' · ') : '';

  return pageMetadata(title, description, '/', {
    title: 'CollegePapers — Real Exam Papers, Zero Clutter',
    description: 'Student-built archive of previous year question papers. No ads inside PDFs.',
    image: {
      url: buildOgImageUrl({ kind: 'site', college: socialCollege }),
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
  const paperCount = Number(stats.paperCount || 0);

  const title = `Affiliated Colleges | ${label}${location ? ` \u00b7 ${location}` : ''} | CollegePapers`;
  const parts = [
    `Browse ${collegeCount} affiliated ${collegeCount === 1 ? 'college' : 'colleges'}${
      stats.hasUniversityOfferings ? ' and campus programmes' : ''
    } under ${label}${location ? ` in ${location}` : ''}`,
  ];
  if (paperCount > 0) {
    parts.push(
      `${paperCount} published ${paperCount === 1 ? 'paper' : 'papers'}${yearRange ? ` (${yearRange})` : ''}`
    );
  }
  const description = `${parts.join(' with ')} on CollegePapers.`;

  const uniShort = socialInstitutionLabel(university);
  const collegeSummary = `${collegeCount} affiliated ${collegeCount === 1 ? 'college' : 'colleges'}`;
  const social = {
    title: `${uniShort} Affiliated Colleges — PYQs`,
    description: [collegeSummary, location || 'CollegePapers'].filter(Boolean).join(' · '),
    image: {
      url: buildOgImageUrl({
        kind: 'hub',
        eyebrow: 'Affiliated Colleges',
        title: `${uniShort} Colleges`,
        subtitle: location ? `${collegeSummary} in ${location}` : collegeSummary,
        college: uniShort,
      }),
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
  const label = institutionDisplayLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats.years);
  const parentLabel = parentUniversity ? parentUniversity.short_name || parentUniversity.name : '';
  const offeringCount = Number(stats.offeringCount || 0);
  const paperCount = Number(stats.paperCount || 0);

  const title = `Previous Year Papers at ${label}${location ? ` \u00b7 ${location}` : ''} | CollegePapers`;
  const scope = parentLabel ? `${label} (${parentLabel})` : label;
  const locationText = location ? ` in ${location}` : '';
  const detail =
    offeringCount > 0 && paperCount > 0
      ? `${offeringCount} ${offeringCount === 1 ? 'programme' : 'programmes'} and ${paperCount} published ${
          paperCount === 1 ? 'paper' : 'papers'
        }${yearRange ? ` (${yearRange})` : ''}`
      : 'programmes and previous year question papers';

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
      url: buildOgImageUrl({
        kind: 'hub',
        eyebrow: parentShort ? `${parentShort} Affiliated` : 'Institution Archive',
        title: instShort,
        subtitle: `${progSummary}${yearRange ? ` · ${yearRange}` : ''}`,
        college: location || instShort,
      }),
      width: 1200,
      height: 630,
      alt: `${instShort} — CollegePapers`,
    },
  };

  return pageMetadata(
    title,
    `Browse ${detail} at ${scope}${locationText} on CollegePapers.`,
    academicPath(institution.code),
    social
  );
}

export function buildOfferingMetadata(institution, offering, stats) {
  if (!institution || !offering || !stats?.isEligible) {
    return noIndexMetadata();
  }
  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;
  const instLabel = institutionDisplayLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats.years);
  const semesterCount = Number(stats.semesterCount || 0);
  const paperCount = Number(stats.paperCount || 0);

  const title = `${offeringName} Previous Year Papers \u00b7 ${instLabel} | CollegePapers`;
  const locationText = location ? ` (${location})` : '';
  const statsText =
    paperCount > 0
      ? `${paperCount} published ${paperCount === 1 ? 'paper' : 'papers'} across ${semesterCount} ${
          semesterCount === 1 ? 'semester' : 'semesters'
        }${yearRange ? ` (${yearRange})` : ''}`
      : 'previous year question papers by semester';

  const courseShort = socialProgramLabel(offering);
  const instShort = socialInstitutionLabel(institution);
  const semText = semesterCount > 0 ? `${semesterCount} ${semesterCount === 1 ? 'semester' : 'semesters'}` : 'Browse semesters';
  const social = {
    title: `${courseShort} Previous Year Papers — ${instShort}`,
    description: [semText, yearRange, instShort].filter(Boolean).join(' · '),
    image: {
      url: buildOgImageUrl({
        kind: 'hub',
        eyebrow: instShort,
        title: `${courseShort} Question Papers`,
        subtitle: [semText, yearRange].filter(Boolean).join(' · '),
        college: instShort,
      }),
      width: 1200,
      height: 630,
      alt: `${courseShort} Question Papers — ${instShort}`,
    },
  };

  return pageMetadata(
    title,
    `Browse ${offeringName} ${statsText} at ${instLabel}${locationText} on CollegePapers.`,
    academicPath(institution.code, offering.code),
    social
  );
}

export function buildSemesterMetadata(institution, offering, semesterNumber, stats) {
  const semNum = Number(semesterNumber);
  if (!institution || !offering || !Number.isFinite(semNum) || !stats?.isEligible) {
    return noIndexMetadata();
  }
  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;
  const instLabel = institutionDisplayLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(stats.years);
  const subjectCount = Number(stats.subjectCount || 0);
  const paperCount = Number(stats.paperCount || 0);

  const title = `Semester ${semNum} ${offeringName} Papers \u00b7 ${instLabel} | CollegePapers`;
  const locationText = location ? ` (${location})` : '';
  const statsText =
    paperCount > 0
      ? `${paperCount} published ${paperCount === 1 ? 'paper' : 'papers'} across ${subjectCount} ${
          subjectCount === 1 ? 'subject' : 'subjects'
        }${yearRange ? ` (${yearRange})` : ''}`
      : 'subjects and previous year papers';

  const courseShort = socialProgramLabel(offering);
  const instShort = socialInstitutionLabel(institution);
  const subText = subjectCount > 0 ? `${subjectCount} ${subjectCount === 1 ? 'subject' : 'subjects'}` : 'Subjects & PYQs';
  const social = {
    title: `${courseShort} Sem ${semNum} Question Papers — ${instShort}`,
    description: [subText, yearRange, instShort].filter(Boolean).join(' · '),
    image: {
      url: buildOgImageUrl({
        kind: 'hub',
        eyebrow: `${courseShort} · Semester ${semNum}`,
        title: `Semester ${semNum} Papers`,
        subtitle: [subText, yearRange].filter(Boolean).join(' · '),
        college: instShort,
      }),
      width: 1200,
      height: 630,
      alt: `${courseShort} Semester ${semNum} Papers — ${instShort}`,
    },
  };

  return pageMetadata(
    title,
    `Browse Semester ${semNum} ${offeringName} ${statsText} at ${instLabel}${locationText} on CollegePapers.`,
    academicPath(institution.code, offering.code, semNum),
    social
  );
}

export function buildSubjectMetadata({
  institution,
  offering,
  semesterNumber,
  subject,
  safeSlug,
  category = 'regular',
  isEligible = false,
  summary = null,
  selectedPaper = null,
  filterType = '',
  filterYear = '',
  shareQueryUrl = null,
} = {}) {
  const semNum = Number(semesterNumber);
  if (!institution || !offering || !subject || !safeSlug || !Number.isFinite(semNum) || !isEligible) {
    return noIndexMetadata();
  }

  const canonicalPath = academicPath(institution.code, offering.code, semNum, {
    subject_code: safeSlug,
  });
  const offeringName = offering.display_name || offering.academic_programs?.name || offering.code;
  const subjectLabel =
    subject.subject_code && subject.subject_code !== subject.subject_name
      ? `${subject.subject_name} (${subject.subject_code})`
      : subject.subject_name;
  const instLabel = institutionDisplayLabel(institution);
  const location = formatInstitutionLocation(institution);
  const yearRange = formatYearRange(summary?.years);
  const paperCount = Number(summary?.totalCount || 0);
  const examTypes = Array.isArray(summary?.examTypes) ? summary.examTypes.filter(Boolean) : [];

  const title = `${subjectLabel} Semester ${semNum} Papers \u00b7 ${offeringName} \u00b7 ${instLabel} | CollegePapers`;
  const locationText = location ? ` (${location})` : '';
  const countPart =
    paperCount > 0
      ? `${paperCount} verified ${paperCount === 1 ? 'paper' : 'papers'}${yearRange ? ` (${yearRange})` : ''}`
      : 'previous year question papers';
  const examPart = examTypes.length > 0 ? ` covering ${examTypes.slice(0, 3).join(', ')}` : '';
  const privateOnlyNote =
    summary?.regularCount === 0 && summary?.privateCount > 0 ? ' (Private student category)' : '';
  const description = `Download ${subjectLabel} ${countPart}${examPart}${privateOnlyNote} for Semester ${semNum} ${offeringName} at ${instLabel}${locationText} on CollegePapers.`;

  if (String(category || '').toLowerCase() === 'private') {
    return noIndexMetadata({ canonicalPath, title, description });
  }

  const resolvedExamType =
    selectedPaper?.exam_type ||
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
    subjectName: subject.subject_name,
    examType: resolvedExamType,
    sessionLabel: resolvedSession,
    urlPath: shareQueryUrl || canonicalPath,
  });

  return pageMetadata(title, description, canonicalPath, social);
}
