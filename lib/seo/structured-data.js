import { absoluteUrl, academicPath, safeSubjectSlug, SOCIAL_SHARE_IMAGE_URL } from './shared.mjs';

export function StructuredData({ value }) {
  const json = JSON.stringify(value).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

export function WebsiteData() {
  return <StructuredData value={{
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'CollegePapers',
    url: absoluteUrl('/'),
  }} />;
}

export function BreadcrumbData({ institution, offering, semester, subject, directory = false, parent = null }) {
  const items = [{ name: 'Home', path: '/' }];
  if (parent) {
    items.push({ name: parent.name, path: academicPath(parent.code) + '/colleges' });
  }
  const institutionPath = academicPath(institution.code);
  items.push({ name: institution.name, path: institutionPath + (directory ? '/colleges' : '') });
  if (offering) {
    items.push({
      name: offering.display_name || offering.academic_programs?.name || offering.code,
      path: academicPath(institution.code, offering.code),
    });
  }
  if (semester != null) {
    items.push({
      name: semester.name || `Semester ${Number(semester)}`,
      path: academicPath(institution.code, offering.code, semester),
    });
  }
  if (subject) {
    const slug = safeSubjectSlug(offering, semester, subject);
    if (!slug) return null;
    items.push({
      name: subject.subject_name,
      path: academicPath(institution.code, offering.code, semester, { subject_code: slug }),
    });
  }
  return <StructuredData value={{
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }} />;
}

export function CollectionPageData({ name, description, path, items = [] }) {
  const validItems = Array.isArray(items)
    ? items.filter((item) => item && item.name && item.path)
    : [];

  return <StructuredData value={{
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    ...(description ? { description } : {}),
    url: absoluteUrl(path),
    ...(path === '/' ? { primaryImageOfPage: { '@type': 'ImageObject', url: SOCIAL_SHARE_IMAGE_URL, width: 1200, height: 630 } } : {}),
    ...(validItems.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: validItems.length,
            itemListElement: validItems.map((item, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: item.name,
              url: absoluteUrl(item.path),
            })),
          },
        }
      : {}),
  }} />;
}
