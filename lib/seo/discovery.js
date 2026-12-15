import 'server-only';
import * as React from 'react';
import { supabase } from '../supabase.js';
import { supabasePublic } from '../supabase-public.js';
import { readFeatureFlags } from '../feature-flags.js';
import { chunkArray, fetchAllPaginated, mapWithConcurrency } from '../data/pagination.js';
import {
  getInstitutionOfferingSemesters,
  getInstitutionOfferingsOverview,
  listAffiliatedColleges,
  resolveParentUniversityForInstitution,
} from '../data/catalogue.js';
import {
  FEATURE_FLAGS_TAG,
  PUBLIC_CATALOGUE_TAG,
  runWithPublicDataCache,
} from '../cache/public-cache.js';
import { absoluteUrl, academicPath, safeSubjectSlug } from './shared.mjs';

const cacheFn = typeof React.cache === 'function' ? React.cache : (fn) => fn;

function extractPaperYear(paper) {
  const raw = paper?.examination_year || paper?.examination_session?.match(/\b(19\d{2}|20\d{2})\b/)?.[1] || '';
  const match = String(raw).match(/\b(19\d{2}|20\d{2})\b/);
  return match ? match[1] : null;
}

function extractPaperExamType(paper) {
  return (
    paper?.assessment_type?.name ||
    paper?.examination_category?.display_name ||
    'Semester Exam'
  );
}

function canPaperBePrivate(paper) {
  if (paper?.examination_category?.category_code === 'internal_exams') {
    return false;
  }
  if (Array.isArray(paper?.paper_student_categories)) {
    return paper.paper_student_categories.some((c) => c?.student_category === 'private');
  }
  return true;
}

/**
 * Evaluates regular + private-fallback paper visibility across institutions in bulk
 * using batched `filter_visible_papers_for_institution` RPC calls (chunked by 500 UUIDs)
 * and bounded institution concurrency.
 */
export async function evaluateInstitutionVisibility({
  institutionsById,
  offerings = [],
  adoptions = [],
  schemeSubjects = [],
  localSubjects = [],
  papers = [],
  concurrency = 8,
  rpcClient = supabase,
}) {
  const instMap =
    institutionsById instanceof Map
      ? institutionsById
      : new Map(Object.entries(institutionsById || {}));

  const offeringsByInstId = new Map();
  for (const offering of offerings) {
    if (!offering || offering.is_active === false || !offering.institution_id) continue;
    let list = offeringsByInstId.get(offering.institution_id);
    if (!list) {
      list = [];
      offeringsByInstId.set(offering.institution_id, list);
    }
    list.push(offering);
  }

  const adoptionsByOfferingId = new Map();
  for (const adoption of adoptions) {
    if (!adoption?.institution_course_offering_id) continue;
    let list = adoptionsByOfferingId.get(adoption.institution_course_offering_id);
    if (!list) {
      list = [];
      adoptionsByOfferingId.set(adoption.institution_course_offering_id, list);
    }
    list.push(adoption);
  }

  const schemeSubjectsBySchemeId = new Map();
  for (const subject of schemeSubjects) {
    if (!subject || subject.is_active === false || !subject.academic_scheme_id) continue;
    let list = schemeSubjectsBySchemeId.get(subject.academic_scheme_id);
    if (!list) {
      list = [];
      schemeSubjectsBySchemeId.set(subject.academic_scheme_id, list);
    }
    list.push(subject);
  }

  const localSubjectsByOfferingId = new Map();
  for (const subject of localSubjects) {
    if (!subject || subject.is_active === false || !subject.institution_course_offering_id) continue;
    let list = localSubjectsByOfferingId.get(subject.institution_course_offering_id);
    if (!list) {
      list = [];
      localSubjectsByOfferingId.set(subject.institution_course_offering_id, list);
    }
    list.push(subject);
  }

  const papersByProgAndSubject = new Map();
  const addPaperKey = (programId, subjectId, paper) => {
    if (!programId || !subjectId) return;
    const key = `${programId}:${subjectId}`;
    let list = papersByProgAndSubject.get(key);
    if (!list) {
      list = [];
      papersByProgAndSubject.set(key, list);
    }
    list.push(paper);
  };

  for (const paper of papers) {
    if (!paper || paper.is_published === false || !paper.id) continue;
    addPaperKey(paper.academic_program_id, paper.scheme_subject_id, paper);
    if (paper.offering_local_subject_id && paper.offering_local_subject_id !== paper.scheme_subject_id) {
      addPaperKey(paper.academic_program_id, paper.offering_local_subject_id, paper);
    }
  }

  const plans = [];
  for (const institution of instMap.values()) {
    const instOfferings = offeringsByInstId.get(institution.id) || [];
    const candidatePaperIds = new Set();
    const offeringEntries = [];

    for (const offering of instOfferings) {
      let subjects;
      if (
        Array.isArray(offering.subjects) &&
        offering.subjects.length > 0 &&
        schemeSubjects.length === 0 &&
        localSubjects.length === 0
      ) {
        subjects = [...offering.subjects].sort(
          (a, b) => a.subject_name.localeCompare(b.subject_name) || String(a.id).localeCompare(String(b.id))
        );
      } else {
        const offAdoptions =
          adoptionsByOfferingId.get(offering.id) || offering.adoptions || [];
        const offSchemeIds = new Set(
          offAdoptions.map((a) => a.academic_scheme_id).filter(Boolean)
        );
        const matchedSchemeSubjects = [];
        for (const schemeId of offSchemeIds) {
          for (const s of schemeSubjectsBySchemeId.get(schemeId) || []) {
            matchedSchemeSubjects.push({
              id: s.id,
              institution_course_offering_id: offering.id,
              academic_scheme_id: s.academic_scheme_id,
              semester_id: s.semester_id,
              subject_code: s.subject_code,
              subject_name: s.subject_name,
              subject_type: s.subject_type,
              credits: s.credits,
              semester: s.semester,
              is_local: false,
            });
          }
        }
        const matchedLocalSubjects = (localSubjectsByOfferingId.get(offering.id) || []).map((s) => ({
          id: s.id,
          institution_course_offering_id: offering.id,
          semester_id: s.semester_id,
          subject_code: s.subject_code,
          subject_name: s.subject_name,
          subject_type: s.subject_type,
          credits: s.credits,
          semester: s.semester,
          is_local: true,
        }));
        subjects = [...matchedSchemeSubjects, ...matchedLocalSubjects].sort(
          (a, b) => a.subject_name.localeCompare(b.subject_name) || String(a.id).localeCompare(String(b.id))
        );
      }

      const offeringWithSubjects = { ...offering, subjects };
      const leafCandidates = [];

      for (const subject of subjects) {
        const semesterNumber = Number(subject.semester?.semester_number);
        if (!Number.isFinite(semesterNumber)) continue;
        const safeSlug = safeSubjectSlug(offeringWithSubjects, semesterNumber, subject);
        if (!safeSlug) continue;

        const rawCandidates =
          papersByProgAndSubject.get(`${offering.academic_program_id}:${subject.id}`) || [];
        const dedupedMap = new Map();
        for (const p of rawCandidates) {
          if (!dedupedMap.has(p.id)) {
            dedupedMap.set(p.id, p);
            candidatePaperIds.add(p.id);
          }
        }
        if (dedupedMap.size > 0) {
          leafCandidates.push({
            semesterNumber,
            subject,
            safeSlug,
            candidatePapers: [...dedupedMap.values()],
          });
        }
      }

      offeringEntries.push({
        offering: offeringWithSubjects,
        leafCandidates,
      });
    }

    plans.push({
      institution,
      candidatePaperIds: [...candidatePaperIds],
      offeringEntries,
    });
  }

  const evaluated = await mapWithConcurrency(plans, concurrency, async (plan) => {
    const instStats = {
      institution: plan.institution,
      isEligible: false,
      eligibleOfferings: new Map(),
      paperIds: new Set(),
      examTypes: new Set(),
      years: new Set(),
    };

    if (plan.candidatePaperIds.length === 0) {
      return instStats;
    }

    const regularVisibleSet = new Set();
    for (const chunk of chunkArray(plan.candidatePaperIds, 500)) {
      const { data: visibleRows, error: rpcErr } = await rpcClient.rpc(
        'filter_visible_papers_for_institution',
        {
          p_paper_ids: chunk,
          p_institution_id: plan.institution.id,
          p_student_category: 'regular',
        }
      );
      if (rpcErr) throw rpcErr;
      for (const row of visibleRows || []) {
        regularVisibleSet.add(row.paper_id);
      }
    }

    const privateCandidateIds = new Set();
    for (const entry of plan.offeringEntries) {
      for (const leaf of entry.leafCandidates) {
        for (const p of leaf.candidatePapers) {
          if (!regularVisibleSet.has(p.id) && canPaperBePrivate(p)) {
            privateCandidateIds.add(p.id);
          }
        }
      }
    }

    const privateVisibleSet = new Set();
    if (privateCandidateIds.size > 0) {
      for (const chunk of chunkArray([...privateCandidateIds], 500)) {
        const { data: visibleRows, error: rpcErr } = await rpcClient.rpc(
          'filter_visible_papers_for_institution',
          {
            p_paper_ids: chunk,
            p_institution_id: plan.institution.id,
            p_student_category: 'private',
          }
        );
        if (rpcErr) throw rpcErr;
        for (const row of visibleRows || []) {
          privateVisibleSet.add(row.paper_id);
        }
      }
    }

    for (const entry of plan.offeringEntries) {
      const offStats = {
        offering: entry.offering,
        isEligible: false,
        eligibleSemesters: new Map(),
        paperIds: new Set(),
        examTypes: new Set(),
        years: new Set(),
      };

      for (const leaf of entry.leafCandidates) {
        const regularPapers = leaf.candidatePapers.filter((p) => regularVisibleSet.has(p.id));
        const privatePapers = leaf.candidatePapers.filter(
          (p) =>
            privateVisibleSet.has(p.id) ||
            (regularVisibleSet.has(p.id) &&
              Array.isArray(p.paper_student_categories) &&
              canPaperBePrivate(p))
        );
        const visibleById = new Map();
        for (const p of regularPapers) visibleById.set(p.id, p);
        for (const p of privatePapers) {
          if (!visibleById.has(p.id)) visibleById.set(p.id, p);
        }
        const visiblePapers = [...visibleById.values()];
        if (visiblePapers.length === 0) continue;

        const leafPaperIds = new Set();
        const leafExamTypes = new Set();
        const leafYears = new Set();

        for (const p of visiblePapers) {
          leafPaperIds.add(p.id);
          offStats.paperIds.add(p.id);
          instStats.paperIds.add(p.id);

          const examType = extractPaperExamType(p);
          if (examType) {
            leafExamTypes.add(examType);
            offStats.examTypes.add(examType);
            instStats.examTypes.add(examType);
          }
          const year = extractPaperYear(p);
          if (year) {
            leafYears.add(year);
            offStats.years.add(year);
            instStats.years.add(year);
          }
        }

        let semStats = offStats.eligibleSemesters.get(leaf.semesterNumber);
        if (!semStats) {
          semStats = {
            semesterNumber: leaf.semesterNumber,
            eligibleLeaves: [],
            paperIds: new Set(),
            examTypes: new Set(),
            years: new Set(),
          };
          offStats.eligibleSemesters.set(leaf.semesterNumber, semStats);
        }

        for (const id of leafPaperIds) semStats.paperIds.add(id);
        for (const t of leafExamTypes) semStats.examTypes.add(t);
        for (const y of leafYears) semStats.years.add(y);

        semStats.eligibleLeaves.push({
          subject: leaf.subject,
          safeSlug: leaf.safeSlug,
          regularCount: regularPapers.length,
          privateCount: privatePapers.length,
          paperCount: leafPaperIds.size,
          examTypes: [...leafExamTypes].sort(),
          years: [...leafYears].sort(),
        });
      }

      if (offStats.eligibleSemesters.size > 0) {
        offStats.isEligible = true;
        instStats.eligibleOfferings.set(entry.offering.id, offStats);
      }
    }

    instStats.isEligible = instStats.eligibleOfferings.size > 0;
    return instStats;
  });

  const resultByInstitutionId = new Map();
  for (const item of evaluated) {
    resultByInstitutionId.set(item.institution.id, item);
  }
  return resultByInstitutionId;
}

async function fetchSubjectsAndPapersForScope({
  schemeIds = [],
  offeringIds = [],
  programIds = [],
  semesterIds = [],
  includeSubjects = true,
}) {
  const fetchSchemeSubjects = async () => {
    if (!includeSubjects || schemeIds.length === 0) return [];
    const rows = [];
    for (const chunk of chunkArray(schemeIds, 500)) {
      const batch = await fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('scheme_subjects')
            .select('id, academic_scheme_id, semester_id, subject_code, subject_name, subject_type, credits, semester:semesters(id, semester_number, name)')
            .in('academic_scheme_id', chunk)
            .eq('is_active', true)
            .order('subject_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discovery.schemeSubjects' }
      );
      rows.push(...batch);
    }
    return rows;
  };

  const fetchLocalSubjects = async () => {
    if (!includeSubjects || offeringIds.length === 0) return [];
    const rows = [];
    for (const chunk of chunkArray(offeringIds, 500)) {
      const batch = await fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('offering_local_subjects')
            .select('id, institution_course_offering_id, semester_id, subject_code, subject_name, subject_type, credits, semester:semesters(id, semester_number, name)')
            .in('institution_course_offering_id', chunk)
            .eq('is_active', true)
            .order('subject_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discovery.localSubjects' }
      );
      rows.push(...batch);
    }
    return rows;
  };

  const fetchPapers = async () => {
    if (programIds.length === 0) return [];
    const schemeChunks = schemeIds.length > 0 ? chunkArray(schemeIds, 500) : [null];
    const semesterChunks = semesterIds.length > 0 ? chunkArray(semesterIds, 500) : [null];
    const rows = [];
    for (const progChunk of chunkArray(programIds, 500)) {
      for (const schemeChunk of schemeChunks) {
        for (const semChunk of semesterChunks) {
          const batch = await fetchAllPaginated(
            (from, to) => {
              let query = supabase
                .from('papers')
                .select(
                  'id, academic_program_id, academic_scheme_id, semester_id, scheme_subject_id, offering_local_subject_id, examination_year, examination_session, examination_category:examination_categories(category_code, display_name), assessment_type:assessment_types(name), paper_student_categories(student_category)'
                )
                .eq('is_published', true)
                .in('academic_program_id', progChunk)
                .order('id', { ascending: true });
              if (schemeChunk) {
                query = query.in('academic_scheme_id', schemeChunk);
              }
              if (semChunk) {
                query = query.in('semester_id', semChunk);
              }
              return query.range(from, to);
            },
            { label: 'discovery.papers' }
          );
          rows.push(...batch);
        }
      }
    }
    return rows;
  };

  const [schemeSubjects, localSubjects, papers] = await Promise.all([
    fetchSchemeSubjects(),
    fetchLocalSubjects(),
    fetchPapers(),
  ]);

  return { schemeSubjects, localSubjects, papers };
}

function summarizeInstResult(instResult) {
  if (!instResult) {
    return {
      isEligible: false,
      offeringCount: 0,
      paperCount: 0,
      years: [],
      examTypes: [],
    };
  }
  return {
    isEligible: instResult.isEligible,
    offeringCount: instResult.eligibleOfferings.size,
    paperCount: instResult.paperIds.size,
    years: [...instResult.years].sort(),
    examTypes: [...instResult.examTypes].sort(),
  };
}

/**
 * Discovers all eligible, indexable URLs across the 6-route academic funnel
 * for `/sitemap.xml` and `/sitemap/[segment]`.
 */
export const discoverEligibleCatalogue = cacheFn(async function discoverEligibleCatalogue() {
  const flags = await readFeatureFlags(['previous_year_papers']);
  if (!flags.previous_year_papers) {
    return { enabled: false, locations: [absoluteUrl('/')] };
  }

  const today = new Date().toISOString().slice(0, 10);
  const [institutions, relationships, offerings, adoptions, schemeSubjects, localSubjects, papers] =
    await Promise.all([
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('institutions')
            .select('id, code, name, short_name, institution_type, district, state')
            .eq('is_active', true)
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.institutions' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('institution_relationships')
            .select('id, parent_institution_id, child_institution_id, relationship_type, valid_from, valid_until')
            .eq('relationship_type', 'affiliated_to')
            .lte('valid_from', today)
            .or(`valid_until.is.null,valid_until.gt.${today}`)
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.relationships' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('institution_course_offerings')
            .select('id, institution_id, academic_program_id, code, display_name, academic_programs(name)')
            .eq('is_active', true)
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.offerings' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('offering_scheme_adoptions')
            .select('id, institution_course_offering_id, academic_scheme_id, is_current')
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.adoptions' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('scheme_subjects')
            .select('id, academic_scheme_id, semester_id, subject_code, subject_name, semester:semesters(id, semester_number)')
            .eq('is_active', true)
            .order('subject_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.schemeSubjects' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('offering_local_subjects')
            .select('id, institution_course_offering_id, semester_id, subject_code, subject_name, semester:semesters(id, semester_number)')
            .eq('is_active', true)
            .order('subject_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.localSubjects' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabase
            .from('papers')
            .select(
              'id, academic_program_id, academic_scheme_id, semester_id, scheme_subject_id, offering_local_subject_id, examination_year, examination_session, examination_category:examination_categories(category_code, display_name), assessment_type:assessment_types(name), paper_student_categories(student_category)'
            )
            .eq('is_published', true)
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'discoverEligibleCatalogue.papers' }
      ),
    ]);

  const activeById = new Map(institutions.map((inst) => [inst.id, inst]));
  const offeringsInstIds = new Set(offerings.map((o) => o.institution_id));
  const destinations = new Map();
  const addDestination = (institution, directory = null) => {
    const existing = destinations.get(institution.code);
    if (!existing) {
      destinations.set(institution.code, {
        institution,
        directories: directory ? new Set([directory]) : new Set(),
      });
      return;
    }
    if (directory) {
      existing.directories.add(directory);
    }
  };

  for (const institution of institutions) {
    if (institution.institution_type === 'autonomous_college') {
      addDestination(institution);
      continue;
    }
    if (institution.institution_type !== 'university') {
      continue;
    }
    const directory = `${academicPath(institution.code)}/colleges`;
    if (offeringsInstIds.has(institution.id)) {
      addDestination(institution, directory);
    }
    for (const rel of relationships) {
      if (rel.parent_institution_id !== institution.id) continue;
      const child = activeById.get(rel.child_institution_id);
      if (!child) continue;
      addDestination(child, directory);
    }
  }

  for (const institution of institutions) {
    if (
      institution.institution_type === 'affiliated_college' &&
      offeringsInstIds.has(institution.id) &&
      !destinations.has(institution.code)
    ) {
      addDestination(institution);
    }
  }

  const destInstitutionsById = new Map();
  for (const { institution } of destinations.values()) {
    destInstitutionsById.set(institution.id, institution);
  }

  const visibilityByInst = await evaluateInstitutionVisibility({
    institutionsById: destInstitutionsById,
    offerings,
    adoptions,
    schemeSubjects,
    localSubjects,
    papers,
    concurrency: 8,
  });

  const locations = new Set([absoluteUrl('/')]);
  for (const { institution: root, directories } of destinations.values()) {
    const instResult = visibilityByInst.get(root.id);
    if (!instResult?.isEligible) continue;

    for (const dir of directories) {
      locations.add(absoluteUrl(dir));
    }
    locations.add(absoluteUrl(academicPath(root.code)));

    for (const offStats of instResult.eligibleOfferings.values()) {
      const offeringCode = offStats.offering.code;
      locations.add(absoluteUrl(academicPath(root.code, offeringCode)));
      for (const semStats of offStats.eligibleSemesters.values()) {
        locations.add(
          absoluteUrl(academicPath(root.code, offeringCode, semStats.semesterNumber))
        );
        for (const leaf of semStats.eligibleLeaves) {
          locations.add(
            absoluteUrl(
              academicPath(root.code, offeringCode, semStats.semesterNumber, {
                subject_code: leaf.safeSlug,
              })
            )
          );
        }
      }
    }
  }

  return { enabled: true, locations: [...locations].sort() };
});

function isNotFoundError(err) {
  return /not found|invalid/i.test(String(err?.message || ''));
}

function hydrateCachedEligibilityResult(payload) {
  const { notFoundMessage, ...rest } = payload;
  return {
    ...rest,
    error: notFoundMessage ? new Error(notFoundMessage) : null,
  };
}

async function computeUniversityDirectoryEligibility(universityCode) {
  const emptyStats = {
    isEligible: false,
    collegeCount: 0,
    totalCollegeCount: 0,
    hasUniversityOfferings: false,
    paperCount: 0,
    years: [],
    examTypes: [],
  };

  const flags = await readFeatureFlags(['previous_year_papers']);
  const affiliation = await listAffiliatedColleges(universityCode);
  if (affiliation.error || !affiliation.university) {
    if (!affiliation.university && (!affiliation.error || isNotFoundError(affiliation.error))) {
      return {
        enabled: flags.previous_year_papers,
        university: null,
        colleges: [],
        universityOfferings: [],
        hasUniversityOfferings: false,
        collegeStatsById: {},
        stats: emptyStats,
        notFoundMessage: affiliation.error?.message || `University '${universityCode}' not found`,
      };
    }
    throw affiliation.error || new Error('Failed loading affiliated colleges');
  }

  const { university, colleges, universityOfferings, hasUniversityOfferings } = affiliation;
  if (!flags.previous_year_papers) {
    return {
      enabled: false,
      university,
      colleges,
      universityOfferings,
      hasUniversityOfferings,
      collegeStatsById: {},
      stats: { ...emptyStats, totalCollegeCount: colleges.length },
      notFoundMessage: null,
    };
  }

  const targetInstitutions = [
    ...(hasUniversityOfferings ? [university] : []),
    ...colleges,
  ];
  if (targetInstitutions.length === 0) {
    return {
      enabled: true,
      university,
      colleges,
      universityOfferings,
      hasUniversityOfferings,
      collegeStatsById: {},
      stats: emptyStats,
      notFoundMessage: null,
    };
  }

  const targetIds = targetInstitutions.map((inst) => inst.id);
  const offerings = [];
  for (const idChunk of chunkArray(targetIds, 500)) {
    const batch = await fetchAllPaginated(
      (from, to) =>
        supabasePublic
          .from('institution_course_offerings')
          .select(
            'id, institution_id, academic_program_id, code, display_name, is_active, academic_programs(name), adoptions:offering_scheme_adoptions(id, academic_scheme_id, is_current)'
          )
          .in('institution_id', idChunk)
          .eq('is_active', true)
          .order('id', { ascending: true })
          .range(from, to),
      { label: 'getUniversityDirectoryEligibility.offerings' }
    );
    offerings.push(...batch);
  }

  const offeringIds = offerings.map((o) => o.id);
  const schemeIds = [
    ...new Set(
      offerings.flatMap((o) =>
        (o.adoptions || []).map((a) => a.academic_scheme_id).filter(Boolean)
      )
    ),
  ];
  const programIds = [
    ...new Set(offerings.map((o) => o.academic_program_id).filter(Boolean)),
  ];

  const { schemeSubjects, localSubjects, papers } = await fetchSubjectsAndPapersForScope({
    schemeIds,
    offeringIds,
    programIds,
  });

  const visibilityByInst = await evaluateInstitutionVisibility({
    institutionsById: new Map(targetInstitutions.map((inst) => [inst.id, inst])),
    offerings,
    schemeSubjects,
    localSubjects,
    papers,
    concurrency: 8,
  });

  const collegeStatsById = {};
  const allPaperIds = new Set();
  const allYears = new Set();
  const allExamTypes = new Set();
  let eligibleCollegeCount = 0;

  for (const inst of targetInstitutions) {
    const instResult = visibilityByInst.get(inst.id);
    const summary = summarizeInstResult(instResult);
    collegeStatsById[inst.id] = summary;
    if (instResult) {
      for (const id of instResult.paperIds) allPaperIds.add(id);
      for (const y of instResult.years) allYears.add(y);
      for (const t of instResult.examTypes) allExamTypes.add(t);
    }
    if (inst.id !== university.id && summary.isEligible) {
      eligibleCollegeCount += 1;
    }
  }

  const campusEligible = Boolean(
    hasUniversityOfferings && collegeStatsById[university.id]?.isEligible
  );

  return {
    enabled: true,
    university,
    colleges,
    universityOfferings,
    hasUniversityOfferings,
    collegeStatsById,
    stats: {
      isEligible: campusEligible || eligibleCollegeCount > 0,
      collegeCount: eligibleCollegeCount,
      totalCollegeCount: colleges.length,
      hasUniversityOfferings: campusEligible,
      paperCount: allPaperIds.size,
      years: [...allYears].sort(),
      examTypes: [...allExamTypes].sort(),
    },
    notFoundMessage: null,
  };
}

/**
 * Scoped eligibility loader for `/institutions/[institution]/colleges`.
 */
export const getUniversityDirectoryEligibility = cacheFn(
  async function getUniversityDirectoryEligibility(universityCode) {
    try {
      const payload = await runWithPublicDataCache(
        ['dir-eligibility', String(universityCode || '')],
        [PUBLIC_CATALOGUE_TAG, FEATURE_FLAGS_TAG],
        60,
        computeUniversityDirectoryEligibility,
        [universityCode]
      );
      return hydrateCachedEligibilityResult(payload);
    } catch (error) {
      return {
        enabled: false,
        university: null,
        colleges: [],
        universityOfferings: [],
        hasUniversityOfferings: false,
        collegeStatsById: {},
        stats: { isEligible: false, collegeCount: 0, totalCollegeCount: 0, hasUniversityOfferings: false, paperCount: 0, years: [], examTypes: [] },
        error,
      };
    }
  }
);

async function computeInstitutionEligibilitySummary(institutionCode) {
  const emptyStats = {
    isEligible: false,
    offeringCount: 0,
    totalOfferingCount: 0,
    paperCount: 0,
    years: [],
    examTypes: [],
  };

  const flags = await readFeatureFlags(['previous_year_papers']);
  const overview = await getInstitutionOfferingsOverview(institutionCode);
  if (overview.error || !overview.institution) {
    if (!overview.institution && (!overview.error || isNotFoundError(overview.error))) {
      return {
        enabled: flags.previous_year_papers,
        institution: null,
        parentUniversity: null,
        offerings: [],
        offeringStatsById: {},
        stats: emptyStats,
        notFoundMessage: overview.error?.message || `Institution '${institutionCode}' not found`,
      };
    }
    throw overview.error || new Error('Failed loading institution overview');
  }

  const { institution, offerings } = overview;
  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

  if (!flags.previous_year_papers || offerings.length === 0) {
    return {
      enabled: flags.previous_year_papers,
      institution,
      parentUniversity,
      offerings,
      offeringStatsById: {},
      stats: { ...emptyStats, totalOfferingCount: offerings.length },
      notFoundMessage: null,
    };
  }

  const offeringsWithInst = offerings.map((o) => ({ ...o, institution_id: institution.id }));
  const offeringIds = offeringsWithInst.map((o) => o.id);
  const schemeIds = [
    ...new Set(
      offeringsWithInst.flatMap((o) =>
        (o.adoptions || []).map((a) => a.academic_scheme_id).filter(Boolean)
      )
    ),
  ];
  const programIds = [
    ...new Set(offeringsWithInst.map((o) => o.academic_program_id).filter(Boolean)),
  ];

  const { schemeSubjects, localSubjects, papers } = await fetchSubjectsAndPapersForScope({
    schemeIds,
    offeringIds,
    programIds,
  });

  const visibilityByInst = await evaluateInstitutionVisibility({
    institutionsById: new Map([[institution.id, institution]]),
    offerings: offeringsWithInst,
    schemeSubjects,
    localSubjects,
    papers,
    concurrency: 1,
  });

  const instResult = visibilityByInst.get(institution.id);
  const offeringStatsById = {};
  for (const off of offerings) {
    const offStats = instResult?.eligibleOfferings.get(off.id);
    offeringStatsById[off.id] = offStats
      ? {
          isEligible: true,
          semesterCount: offStats.eligibleSemesters.size,
          paperCount: offStats.paperIds.size,
          years: [...offStats.years].sort(),
          examTypes: [...offStats.examTypes].sort(),
        }
      : {
          isEligible: false,
          semesterCount: 0,
          paperCount: 0,
          years: [],
          examTypes: [],
        };
  }

  return {
    enabled: true,
    institution,
    parentUniversity,
    offerings,
    offeringStatsById,
    stats: {
      ...summarizeInstResult(instResult),
      totalOfferingCount: offerings.length,
    },
    notFoundMessage: null,
  };
}

/**
 * Scoped eligibility loader for `/institutions/[institution]`.
 */
export const getInstitutionEligibilitySummary = cacheFn(
  async function getInstitutionEligibilitySummary(institutionCode) {
    try {
      const payload = await runWithPublicDataCache(
        ['inst-eligibility', String(institutionCode || '')],
        [PUBLIC_CATALOGUE_TAG, FEATURE_FLAGS_TAG],
        60,
        computeInstitutionEligibilitySummary,
        [institutionCode]
      );
      return hydrateCachedEligibilityResult(payload);
    } catch (error) {
      return {
        enabled: false,
        institution: null,
        parentUniversity: null,
        offerings: [],
        offeringStatsById: {},
        stats: { isEligible: false, offeringCount: 0, totalOfferingCount: 0, paperCount: 0, years: [], examTypes: [] },
        error,
      };
    }
  }
);

async function computeOfferingEligibilitySummary(institutionCode, offeringCode) {
  const emptyStats = {
    isEligible: false,
    semesterCount: 0,
    totalSemesterCount: 0,
    paperCount: 0,
    years: [],
    examTypes: [],
  };

  const flags = await readFeatureFlags(['previous_year_papers']);
  const [overview, semResult] = await Promise.all([
    getInstitutionOfferingsOverview(institutionCode),
    getInstitutionOfferingSemesters(institutionCode, offeringCode),
  ]);

  const institution = semResult.institution || overview.institution;
  const baseError = semResult.error || overview.error;
  if (baseError || !institution) {
    if (!institution && (!baseError || isNotFoundError(baseError))) {
      return {
        enabled: flags.previous_year_papers,
        institution: null,
        parentUniversity: null,
        offering: null,
        siblingOfferings: [],
        semesterStatsByNumber: {},
        stats: emptyStats,
        notFoundMessage: baseError?.message || `Institution '${institutionCode}' not found`,
      };
    }
    throw baseError || new Error('Failed loading offering');
  }

  const offering = (semResult.offerings || []).find((o) => o.code === offeringCode) || null;
  if (!offering) {
    return {
      enabled: flags.previous_year_papers,
      institution,
      parentUniversity: null,
      offering: null,
      siblingOfferings: [],
      semesterStatsByNumber: {},
      stats: emptyStats,
      notFoundMessage: null,
    };
  }

  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

  const totalSemesters = [
    ...new Set(
      (offering.subjects || [])
        .map((s) => Number(s.semester?.semester_number))
        .filter(Number.isFinite)
    ),
  ];

  if (!flags.previous_year_papers) {
    return {
      enabled: false,
      institution,
      parentUniversity,
      offering,
      siblingOfferings: [],
      semesterStatsByNumber: {},
      stats: { ...emptyStats, totalSemesterCount: totalSemesters.length },
      notFoundMessage: null,
    };
  }

  const allOfferings = (overview.offerings || []).map((o) => ({
    ...o,
    institution_id: institution.id,
    subjects: o.id === offering.id ? offering.subjects : [],
  }));
  const offeringIds = allOfferings.map((o) => o.id);
  const schemeIds = [
    ...new Set(
      allOfferings.flatMap((o) =>
        (o.adoptions || []).map((a) => a.academic_scheme_id).filter(Boolean)
      )
    ),
  ];
  const programIds = [
    ...new Set(allOfferings.map((o) => o.academic_program_id).filter(Boolean)),
  ];

  const { schemeSubjects, localSubjects, papers } = await fetchSubjectsAndPapersForScope({
    schemeIds,
    offeringIds,
    programIds,
  });

  const visibilityByInst = await evaluateInstitutionVisibility({
    institutionsById: new Map([[institution.id, institution]]),
    offerings: allOfferings,
    schemeSubjects,
    localSubjects,
    papers,
    concurrency: 1,
  });

  const instResult = visibilityByInst.get(institution.id);
  const targetStats = instResult?.eligibleOfferings.get(offering.id);
  const semesterStatsByNumber = {};
  if (targetStats) {
    for (const [semNum, semStats] of targetStats.eligibleSemesters.entries()) {
      semesterStatsByNumber[semNum] = {
        semesterNumber: semNum,
        isEligible: true,
        eligibleSubjectCount: semStats.eligibleLeaves.length,
        paperCount: semStats.paperIds.size,
        years: [...semStats.years].sort(),
        examTypes: [...semStats.examTypes].sort(),
      };
    }
  }

  const siblingOfferings = allOfferings
    .filter((o) => o.id !== offering.id && instResult?.eligibleOfferings.has(o.id))
    .map((o) => ({
      id: o.id,
      code: o.code,
      name: o.display_name || o.academic_programs?.name || o.code,
      paperCount: instResult.eligibleOfferings.get(o.id).paperIds.size,
    }));

  return {
    enabled: true,
    institution,
    parentUniversity,
    offering,
    siblingOfferings,
    semesterStatsByNumber,
    stats: {
      isEligible: Boolean(targetStats?.isEligible),
      semesterCount: targetStats ? targetStats.eligibleSemesters.size : 0,
      totalSemesterCount: totalSemesters.length,
      paperCount: targetStats ? targetStats.paperIds.size : 0,
      years: targetStats ? [...targetStats.years].sort() : [],
      examTypes: targetStats ? [...targetStats.examTypes].sort() : [],
    },
    notFoundMessage: null,
  };
}

/**
 * Scoped eligibility loader for `/institutions/[institution]/[offering]`.
 */
export const getOfferingEligibilitySummary = cacheFn(
  async function getOfferingEligibilitySummary(institutionCode, offeringCode) {
    try {
      const payload = await runWithPublicDataCache(
        ['off-eligibility', String(institutionCode || ''), String(offeringCode || '')],
        [PUBLIC_CATALOGUE_TAG, FEATURE_FLAGS_TAG],
        60,
        computeOfferingEligibilitySummary,
        [institutionCode, offeringCode]
      );
      return hydrateCachedEligibilityResult(payload);
    } catch (error) {
      return {
        enabled: false,
        institution: null,
        parentUniversity: null,
        offering: null,
        siblingOfferings: [],
        semesterStatsByNumber: {},
        stats: { isEligible: false, semesterCount: 0, totalSemesterCount: 0, paperCount: 0, years: [], examTypes: [] },
        error,
      };
    }
  }
);

async function computeSemesterEligibilitySummary(institutionCode, offeringCode, semNum) {
  const emptyStats = {
    isEligible: false,
    subjectCount: 0,
    totalSubjectCount: 0,
    paperCount: 0,
    years: [],
    examTypes: [],
  };

  const flags = await readFeatureFlags(['previous_year_papers']);
  const semResult = await getInstitutionOfferingSemesters(institutionCode, offeringCode);
  if (semResult.error || !semResult.institution) {
    if (!semResult.institution && (!semResult.error || isNotFoundError(semResult.error))) {
      return {
        enabled: flags.previous_year_papers,
        institution: null,
        parentUniversity: null,
        offering: null,
        semesterNumber: semNum,
        subjects: [],
        siblingSemesters: [],
        subjectStatsById: {},
        stats: emptyStats,
        notFoundMessage: semResult.error?.message || `Institution '${institutionCode}' not found`,
      };
    }
    throw semResult.error || new Error('Failed loading semester');
  }

  const { institution } = semResult;
  const offering = (semResult.offerings || []).find((o) => o.code === offeringCode) || null;
  const subjects = offering
    ? (offering.subjects || []).filter((s) => Number(s.semester?.semester_number) === semNum)
    : [];

  if (!offering || !Number.isFinite(semNum) || subjects.length === 0) {
    return {
      enabled: flags.previous_year_papers,
      institution,
      parentUniversity: null,
      offering,
      semesterNumber: semNum,
      subjects: [],
      siblingSemesters: [],
      subjectStatsById: {},
      stats: emptyStats,
      notFoundMessage: null,
    };
  }

  const parentUniversity =
    institution.institution_type === 'affiliated_college'
      ? await resolveParentUniversityForInstitution(institution.id)
      : null;

  if (!flags.previous_year_papers) {
    return {
      enabled: false,
      institution,
      parentUniversity,
      offering,
      semesterNumber: semNum,
      subjects,
      siblingSemesters: [],
      subjectStatsById: {},
      stats: { ...emptyStats, totalSubjectCount: subjects.length },
      notFoundMessage: null,
    };
  }

  const programIds = offering.academic_program_id ? [offering.academic_program_id] : [];
  const schemeIds = [
    ...new Set(
      (offering.adoptions || []).map((a) => a.academic_scheme_id).filter(Boolean)
    ),
  ];
  const { papers } = await fetchSubjectsAndPapersForScope({
    programIds,
    schemeIds,
    includeSubjects: false,
  });

  const visibilityByInst = await evaluateInstitutionVisibility({
    institutionsById: new Map([[institution.id, institution]]),
    offerings: [{ ...offering, institution_id: institution.id }],
    papers,
    concurrency: 1,
  });

  const instResult = visibilityByInst.get(institution.id);
  const offStats = instResult?.eligibleOfferings.get(offering.id);
  const semStats = offStats?.eligibleSemesters.get(semNum);

  const subjectStatsById = {};
  if (semStats) {
    for (const leaf of semStats.eligibleLeaves) {
      subjectStatsById[leaf.subject.id] = {
        isEligible: true,
        safeSlug: leaf.safeSlug,
        regularCount: leaf.regularCount,
        privateCount: leaf.privateCount,
        paperCount: leaf.paperCount,
        years: leaf.years,
        examTypes: leaf.examTypes,
      };
    }
  }

  const siblingSemesters = offStats
    ? [...offStats.eligibleSemesters.values()]
        .filter((s) => s.semesterNumber !== semNum)
        .sort((a, b) => a.semesterNumber - b.semesterNumber)
        .map((s) => ({
          semesterNumber: s.semesterNumber,
          paperCount: s.paperIds.size,
          subjectCount: s.eligibleLeaves.length,
        }))
    : [];

  return {
    enabled: true,
    institution,
    parentUniversity,
    offering,
    semesterNumber: semNum,
    subjects,
    siblingSemesters,
    subjectStatsById,
    stats: {
      isEligible: Boolean(semStats && semStats.eligibleLeaves.length > 0),
      subjectCount: semStats ? semStats.eligibleLeaves.length : 0,
      totalSubjectCount: subjects.length,
      paperCount: semStats ? semStats.paperIds.size : 0,
      years: semStats ? [...semStats.years].sort() : [],
      examTypes: semStats ? [...semStats.examTypes].sort() : [],
    },
    notFoundMessage: null,
  };
}

/**
 * Scoped eligibility loader for `/institutions/[institution]/[offering]/[semester]`.
 */
export const getSemesterEligibilitySummary = cacheFn(
  async function getSemesterEligibilitySummary(institutionCode, offeringCode, semesterNumber) {
    const semNum = Number(semesterNumber);
    try {
      const payload = await runWithPublicDataCache(
        ['sem-eligibility', String(institutionCode || ''), String(offeringCode || ''), String(semNum)],
        [PUBLIC_CATALOGUE_TAG, FEATURE_FLAGS_TAG],
        60,
        computeSemesterEligibilitySummary,
        [institutionCode, offeringCode, semNum]
      );
      return hydrateCachedEligibilityResult(payload);
    } catch (error) {
      return {
        enabled: false,
        institution: null,
        parentUniversity: null,
        offering: null,
        semesterNumber: semNum,
        subjects: [],
        siblingSemesters: [],
        subjectStatsById: {},
        stats: { isEligible: false, subjectCount: 0, totalSubjectCount: 0, paperCount: 0, years: [], examTypes: [] },
        error,
      };
    }
  }
);

async function computeSubjectSiblingEligibility(institution, offering, semNum, semSubjects) {
  const programIds = offering.academic_program_id ? [offering.academic_program_id] : [];
  const schemeIds = [
    ...new Set(
      (offering.adoptions || []).map((a) => a.academic_scheme_id).filter(Boolean)
    ),
  ];
  const semesterIds = [
    ...new Set(semSubjects.map((s) => s.semester_id).filter(Boolean)),
  ];

  const { papers } = await fetchSubjectsAndPapersForScope({
    programIds,
    schemeIds,
    semesterIds,
    includeSubjects: false,
  });

  const visibilityByInst = await evaluateInstitutionVisibility({
    institutionsById: new Map([[institution.id, institution]]),
    offerings: [{ ...offering, institution_id: institution.id, subjects: semSubjects }],
    papers,
    concurrency: 1,
  });

  const instResult = visibilityByInst.get(institution.id);
  const offStats = instResult?.eligibleOfferings.get(offering.id);
  const semStats = offStats?.eligibleSemesters.get(semNum);

  const subjectStatsById = {};
  if (semStats) {
    for (const leaf of semStats.eligibleLeaves) {
      subjectStatsById[leaf.subject.id] = {
        isEligible: true,
        safeSlug: leaf.safeSlug,
        regularCount: leaf.regularCount,
        privateCount: leaf.privateCount,
        paperCount: leaf.paperCount,
        years: leaf.years,
        examTypes: leaf.examTypes,
      };
    }
  }

  return {
    subjects: semSubjects,
    subjectStatsById,
  };
}

/**
 * Narrowed single-semester sibling eligibility loader for `[subject]/page.js` CrossLinks.
 * Exits immediately with 0 DB/RPC calls when the semester has <= 1 subject.
 */
export const getSubjectSiblingEligibility = cacheFn(
  async function getSubjectSiblingEligibility({ institution, offering, semesterNumber }) {
    const semNum = Number(semesterNumber);
    if (!institution?.id || !offering?.id || !Number.isFinite(semNum)) {
      return { subjects: [], subjectStatsById: {}, error: null };
    }

    const semSubjects = (offering.subjects || []).filter(
      (s) => Number(s.semester?.semester_number) === semNum
    );
    if (semSubjects.length <= 1) {
      return { subjects: [], subjectStatsById: {}, error: null };
    }

    try {
      const payload = await runWithPublicDataCache(
        ['subj-siblings', institution.id, offering.id, String(semNum)],
        [PUBLIC_CATALOGUE_TAG, FEATURE_FLAGS_TAG],
        60,
        computeSubjectSiblingEligibility,
        [institution, offering, semNum, semSubjects]
      );
      return {
        subjects: payload.subjects || semSubjects,
        subjectStatsById: payload.subjectStatsById || {},
        error: null,
      };
    } catch (error) {
      return { subjects: [], subjectStatsById: {}, error };
    }
  }
);
