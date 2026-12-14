export const SITE_ORIGIN = 'https://www.collegepapers.site';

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

export function pageMetadata(title, description, path) {
  const url = absoluteUrl(path);
  const image = { url: absoluteUrl('/collegepapers-share.png'), width: 1200, height: 630, alt: 'CollegePapers previous year question papers' };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: 'CollegePapers', type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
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
