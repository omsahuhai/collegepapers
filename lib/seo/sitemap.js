import 'server-only';
import {
  listInstitutions,
  listAffiliatedColleges,
  getInstitutionOfferingsOverview,
  getInstitutionOfferingSemesters,
  getInstitutionOfferingSemesterSubjects,
} from '../data/catalogue.js';
import { listVisiblePapersForStudent } from '../data/papers.js';
import { readFeatureFlags } from '../feature-flags.js';
import { academicPath, absoluteUrl, findSubject, safeSubjectSlug } from './shared.mjs';

const MAX_LOCATIONS = 49000;

export async function sitemapLocations() {
  const locations = new Set([absoluteUrl('/')]);
  const flags = await readFeatureFlags(['previous_year_papers']);
  if (!flags.previous_year_papers) return [...locations];

  const { data: institutions, error } = await listInstitutions();
  if (error) throw new Error('Institution catalogue unavailable');
  const destinations = new Map();
  for (const institution of institutions) {
    if (institution.institution_type !== 'university') {
      destinations.set(institution.code, { institution, directories: [] });
      continue;
    }
    const affiliation = await listAffiliatedColleges(institution.code);
    if (affiliation.error) throw new Error('Affiliation catalogue unavailable');
    const directory = academicPath(institution.code) + '/colleges';
    if (affiliation.hasUniversityOfferings) {
      destinations.set(institution.code, { institution, directories: [directory] });
    }
    for (const college of affiliation.colleges) {
      const existing = destinations.get(college.code);
      destinations.set(college.code, {
        institution: college,
        directories: [...(existing?.directories || []), directory],
      });
    }
  }

  for (const { institution: root, directories } of destinations.values()) {
    const overview = await getInstitutionOfferingsOverview(root.code);
    if (overview.error) throw new Error('Offering catalogue unavailable');
    for (const candidate of overview.offerings) {
      const semestersResult = await getInstitutionOfferingSemesters(root.code, candidate.code);
      if (semestersResult.error) throw new Error('Semester catalogue unavailable');
      const offering = semestersResult.offerings.find((item) => item.code === candidate.code);
      if (!offering) continue;
      const semesterNumbers = [...new Set(offering.subjects
        .map((subject) => Number(subject.semester?.semester_number))
        .filter(Number.isFinite))];
      for (const semester of semesterNumbers) {
        const result = await getInstitutionOfferingSemesterSubjects(root.code, offering.code, semester);
        if (result.error) throw new Error('Subject catalogue unavailable');
        const narrowed = result.offerings.find((item) => item.code === offering.code);
        if (!narrowed) continue;
        for (const candidateSubject of narrowed.subjects) {
          if (Number(candidateSubject.semester?.semester_number) !== semester) continue;
          const safeSlug = safeSubjectSlug(narrowed, semester, candidateSubject);
          if (!safeSlug) continue;
          // Only advertise the same subject that the public route resolves for this slug.
          const subject = findSubject(narrowed, semester, safeSlug);
          if (!subject || subject.id !== candidateSubject.id) continue;
          const visible = await listVisiblePapersForStudent({
            institutionId: result.institution.id,
            offeringId: narrowed.id,
            subjectId: subject.id,
            studentCategory: 'regular',
          });
          if (visible.status !== 200) throw new Error('Paper visibility unavailable');
          if (!visible.papers.length) continue;
          for (const path of [
            ...directories,
            academicPath(root.code),
            academicPath(root.code, narrowed.code),
            academicPath(root.code, narrowed.code, semester),
            academicPath(root.code, narrowed.code, semester, { subject_code: safeSlug }),
          ]) locations.add(absoluteUrl(path));
          if (locations.size > MAX_LOCATIONS) throw new Error('Sitemap exceeds supported size');
        }
      }
    }
  }
  return [...locations].sort();
}
