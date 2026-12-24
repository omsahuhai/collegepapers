import 'server-only';
import * as React from 'react';
import { schemeChoices, resolveAcademicPeriod, subjectsInPeriod } from '../academic-periods.mjs';
import { supabasePublic } from '../supabase-public.js';
import { chunkArray, fetchAllPaginated } from './pagination.js';

const cacheFn = typeof React.cache === 'function' ? React.cache : (fn) => fn;

/**
 * Lists all active verified top-level institutions (universities & autonomous colleges)
 * for the directory / home page.
 * Uses the anonymous Supabase client subject to public RLS policies.
 * Matches the shape expected by app/page.js and SelectionCard.
 */
export const listInstitutions = cacheFn(async function listInstitutions() {
  try {
    const data = await fetchAllPaginated(
      (from, to) =>
        supabasePublic
          .from('institutions')
          .select('id, name, short_name, code, logo_url, district, state, institution_type')
          .in('institution_type', ['university', 'autonomous_college'])
          .eq('is_active', true)
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { label: 'listInstitutions' }
    );
    return { data, error: null };
  } catch (error) {
    return { data: [], error };
  }
});

/**
 * Lists active affiliated colleges and direct campus offerings for a given university.
 * Time-bounded: valid_from <= CURRENT_DATE and (valid_until IS NULL or valid_until > CURRENT_DATE).
 * Wrapped in React.cache so generateMetadata + page component share one request fetch.
 */
export const listAffiliatedColleges = cacheFn(async function listAffiliatedColleges(universityCode) {
  if (!universityCode || typeof universityCode !== 'string') {
    return {
      university: null,
      colleges: [],
      universityOfferings: [],
      hasUniversityOfferings: false,
      error: new Error('Invalid university code'),
    };
  }

  // 1. Fetch university
  const { data: university, error: uniError } = await supabasePublic
    .from('institutions')
    .select('id, code, name, short_name, institution_type, website_url, district, state, logo_url')
    .eq('code', universityCode)
    .eq('institution_type', 'university')
    .eq('is_active', true)
    .maybeSingle();

  if (uniError || !university || university.institution_type !== 'university') {
    return {
      university: null,
      colleges: [],
      universityOfferings: [],
      hasUniversityOfferings: false,
      error: uniError || new Error(`University '${universityCode}' not found`),
    };
  }

  // 2 & 3. Fetch active affiliated colleges + direct university offerings in parallel
  const today = new Date().toISOString().slice(0, 10);
  let relRows;
  let universityOfferings;
  try {
    [relRows, universityOfferings] = await Promise.all([
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('institution_relationships')
            .select(`
              id,
              relationship_type,
              valid_from,
              valid_until,
              child:institutions!institution_relationships_child_institution_id_fkey(
                id,
                code,
                name,
                short_name,
                logo_url,
                district,
                state,
                is_active
              )
            `)
            .eq('parent_institution_id', university.id)
            .eq('relationship_type', 'affiliated_to')
            .lte('valid_from', today)
            .or(`valid_until.is.null,valid_until.gt.${today}`)
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'listAffiliatedColleges.relationships' }
      ),
      fetchAllPaginated(
        (from, to) =>
          supabasePublic
            .from('institution_course_offerings')
            .select('id, code, display_name, is_active')
            .eq('institution_id', university.id)
            .eq('is_active', true)
            .order('id', { ascending: true })
            .range(from, to),
        { label: 'listAffiliatedColleges.directOfferings' }
      ),
    ]);
  } catch (error) {
    return {
      university,
      colleges: [],
      universityOfferings: [],
      hasUniversityOfferings: false,
      error,
    };
  }

  const colleges = relRows
    .filter((r) => r.child && r.child.is_active)
    .map((r) => ({
      id: r.child.id,
      code: r.child.code,
      name: r.child.name,
      short_name: r.child.short_name,
      logo_url: r.child.logo_url,
      district: r.child.district,
      state: r.child.state,
      relationship_id: r.id,
      valid_from: r.valid_from,
      valid_until: r.valid_until,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id)));

  const hasUniversityOfferings = universityOfferings.length > 0;

  return {
    university,
    colleges,
    universityOfferings,
    hasUniversityOfferings,
    error: null,
  };
});

const loadInstitutionOfferingsCore = cacheFn(async function loadInstitutionOfferingsCore(
  institutionCode,
  includeSubjects,
  targetOfferingCode,
  targetSemesterNumber,
  targetSchemeCode = null
) {
  if (!institutionCode || typeof institutionCode !== 'string') {
    return { data: null, institution: null, offerings: [], error: new Error('Invalid institution code') };
  }

  // 1. Fetch institution
  const { data: institution, error: instError } = await supabasePublic
    .from('institutions')
    .select('id, code, name, short_name, institution_type, website_url, district, state')
    .eq('code', institutionCode)
    .eq('is_active', true)
    .maybeSingle();

  if (instError || !institution) {
    return {
      data: null,
      institution: null,
      offerings: [],
      error: instError || new Error(`Institution '${institutionCode}' not found`),
    };
  }

  // 2. Fetch offerings (narrowed to targetOfferingCode when provided)
  let offerings;
  try {
    offerings = await fetchAllPaginated(
      (from, to) => {
        let offQuery = supabasePublic
          .from('institution_course_offerings')
          .select(`
            id,
            code,
            display_name,
            is_active,
            academic_program_id,
            academic_programs(name, code, award_name, degree_level),
            awarding_institution:institutions!institution_course_offerings_awarding_institution_id_fkey(name, code),
            examination_authority:institutions!institution_course_offerings_examination_authority_id_fkey(name, code),
            adoptions:offering_scheme_adoptions(
              id,
              is_current,
              batch_start,
              batch_end,
              uses_legacy_routes,
              academic_scheme_id,
              academic_schemes(id, name, code)
            )
          `)
          .eq('institution_id', institution.id)
          .eq('is_active', true);

        if (targetOfferingCode) {
          offQuery = offQuery.eq('code', targetOfferingCode).order('id', { ascending: true });
        } else {
          offQuery = offQuery.order('display_name', { ascending: true }).order('id', { ascending: true });
        }
        return offQuery.range(from, to);
      },
      { label: 'loadInstitutionOfferingsCore.offerings' }
    );
  } catch (offError) {
    return {
      data: null,
      institution,
      offerings: [],
      error: offError,
    };
  }

  if (offerings.length === 0 || !includeSubjects) {
    const emptyOfferings = offerings.map((offering) => {
      const adoptions = offering.adoptions || [];
      const currentAdoption = adoptions.find((a) => a.is_current) || adoptions[0];
      return {
        id: offering.id,
        code: offering.code,
        display_name: offering.display_name,
        academic_program_id: offering.academic_program_id || null,
        academic_programs: offering.academic_programs,
        academic_schemes: currentAdoption?.academic_schemes || null,
        awarding_institution: offering.awarding_institution,
        examination_authority: offering.examination_authority,
        adoptions,
        subjects: [],
      };
    });

    return {
      data: { institution, offerings: emptyOfferings },
      institution,
      offerings: emptyOfferings,
      error: null,
    };
  }

  // 3. Collect scheme IDs and offering IDs
  const offeringIds = offerings.map((o) => o.id);
  const schemeIdsSet = new Set();
  offerings.forEach((o) => {
    schemeChoices(o).forEach((scheme) => {
      if (targetSemesterNumber == null || (targetSchemeCode ? scheme.code === targetSchemeCode : scheme.legacy)) {
        schemeIdsSet.add(scheme.id);
      }
    });
  });
  const schemeIds = Array.from(schemeIdsSet);

  // 4 & 5. Fetch matching semesters + scheme subjects + local subjects with explicit error propagation
  let targetSemesterIds = targetSemesterNumber != null && schemeIds.length === 0 ? [] : null;
  if (targetSemesterNumber !== null && targetSemesterNumber !== undefined && schemeIds.length > 0) {
    try {
      const matchingSems = [];
      for (const schemeChunk of chunkArray(schemeIds, 500)) {
        const chunkSems = await fetchAllPaginated(
          (from, to) =>
            supabasePublic
              .from('semesters')
              .select('id')
              .in('academic_scheme_id', schemeChunk)
              .eq(targetSchemeCode ? 'period_key' : 'semester_number', targetSchemeCode ? targetSemesterNumber : Number(targetSemesterNumber))
              .order('id', { ascending: true })
              .range(from, to),
          { label: 'loadInstitutionOfferingsCore.semesters' }
        );
        matchingSems.push(...chunkSems);
      }
      targetSemesterIds = matchingSems.map((s) => s.id);
    } catch (semError) {
      return {
        data: null,
        institution,
        offerings: [],
        error: semError,
      };
    }
  }

  const fetchSchemeSubjects = async () => {
    if (schemeIds.length === 0) return [];
    if (targetSemesterIds && targetSemesterIds.length === 0) return [];

    const results = [];
    const semesterChunks = targetSemesterIds ? chunkArray(targetSemesterIds, 500) : [null];
    for (const schemeChunk of chunkArray(schemeIds, 500)) {
      for (const semChunk of semesterChunks) {
        const rows = await fetchAllPaginated(
          (from, to) => {
            let q = supabasePublic
              .from('scheme_subjects')
              .select(`
                id,
                academic_scheme_id,
                semester_id,
                subject_code,
                subject_name,
                subject_type,
                credits,
                semester:semesters(id, semester_number, name, academic_scheme_id, period_key, period_kind, display_order)
              `)
              .in('academic_scheme_id', schemeChunk)
              .eq('is_active', true)
              .order('subject_name', { ascending: true })
              .order('id', { ascending: true });

            if (semChunk) {
              q = q.in('semester_id', semChunk);
            }
            return q.range(from, to);
          },
          { label: 'loadInstitutionOfferingsCore.schemeSubjects' }
        );
        results.push(...rows);
      }
    }
    return results;
  };

  const fetchLocalSubjects = async () => {
    if (offeringIds.length === 0) return [];
    if (targetSemesterIds && targetSemesterIds.length === 0) return [];

    const results = [];
    const semesterChunks = targetSemesterIds ? chunkArray(targetSemesterIds, 500) : [null];
    for (const offeringChunk of chunkArray(offeringIds, 500)) {
      for (const semChunk of semesterChunks) {
        const rows = await fetchAllPaginated(
          (from, to) => {
            let q = supabasePublic
              .from('offering_local_subjects')
              .select(`
                id,
                institution_course_offering_id,
                semester_id,
                subject_code,
                subject_name,
                subject_type,
                credits,
                semester:semesters(id, semester_number, name, academic_scheme_id, period_key, period_kind, display_order)
              `)
              .in('institution_course_offering_id', offeringChunk)
              .eq('is_active', true)
              .order('subject_name', { ascending: true })
              .order('id', { ascending: true });

            if (semChunk) {
              q = q.in('semester_id', semChunk);
            }
            return q.range(from, to);
          },
          { label: 'loadInstitutionOfferingsCore.localSubjects' }
        );
        results.push(...rows);
      }
    }
    return results;
  };

  let schemeSubjects;
  let localSubjects;
  try {
    [schemeSubjects, localSubjects] = await Promise.all([
      fetchSchemeSubjects(),
      fetchLocalSubjects(),
    ]);
  } catch (subjectError) {
    return {
      data: null,
      institution,
      offerings: [],
      error: subjectError,
    };
  }

  // 6. Group subjects into each offering
  const groupedOfferings = offerings.map((offering) => {
    const adoptions = offering.adoptions || [];
    const currentAdoption = adoptions.find((a) => a.is_current) || adoptions[0];
    const academicSchemes = currentAdoption?.academic_schemes || null;

    const offeringSchemeIds = new Set(adoptions.map((a) => a.academic_scheme_id).filter(Boolean));

    const matchingSchemeSubjects = schemeSubjects
      .filter((s) => offeringSchemeIds.has(s.academic_scheme_id))
      .map((s) => ({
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
      }));

    const matchingLocalSubjects = localSubjects
      .filter((s) => s.institution_course_offering_id === offering.id &&
        (!s.semester?.academic_scheme_id || offeringSchemeIds.has(s.semester.academic_scheme_id)))
      .map((s) => ({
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

    const allOfferingSubjects = [...matchingSchemeSubjects, ...matchingLocalSubjects].sort(
      (a, b) => a.subject_name.localeCompare(b.subject_name) || String(a.id).localeCompare(String(b.id))
    );

    return {
      id: offering.id,
      code: offering.code,
      display_name: offering.display_name,
      academic_program_id: offering.academic_program_id || null,
      academic_programs: offering.academic_programs,
      academic_schemes: academicSchemes,
      awarding_institution: offering.awarding_institution,
      examination_authority: offering.examination_authority,
      adoptions,
      subjects: allOfferingSubjects,
    };
  });

  return {
    data: {
      institution,
      offerings: groupedOfferings,
    },
    institution,
    offerings: groupedOfferings,
    error: null,
  };
});

/**
 * Full institution + offerings + subjects loader (backwards compatible, cached per request).
 */
export const getInstitutionWithOfferings = cacheFn(async function getInstitutionWithOfferings(
  institutionCode
) {
  return loadInstitutionOfferingsCore(institutionCode, true, null, null);
});

/**
 * Narrowed loader for /institutions/[institution]: fetches offerings only (skips subjects).
 */
export const getInstitutionOfferingsOverview = cacheFn(async function getInstitutionOfferingsOverview(
  institutionCode
) {
  return loadInstitutionOfferingsCore(institutionCode, false, null, null);
});

/**
 * Narrowed loader for /institutions/[institution]/[offering]: fetches only that offering's subjects.
 */
export const getInstitutionOfferingSemesters = cacheFn(async function getInstitutionOfferingSemesters(
  institutionCode,
  offeringCode
) {
  return loadInstitutionOfferingsCore(institutionCode, true, offeringCode || null, null);
});

/**
 * Narrowed loader for /[semester] and /[subject]: fetches only that offering + that semester's subjects.
 */
export const getInstitutionOfferingSemesterSubjects = cacheFn(
  async function getInstitutionOfferingSemesterSubjects(
    institutionCode,
    offeringCode,
    semesterNumber,
    schemeCode = null
  ) {
    const key = String(semesterNumber);
    const valid = schemeCode ? /^(?:part-|coursework-)?[1-9]\d*$/.test(key) : /^[1-9]\d*$/.test(key);
    if (!valid || (schemeCode && !/^[a-z0-9][a-z0-9_-]*$/.test(schemeCode))) {
      return { data: null, institution: null, offerings: [], error: null };
    }
    const result = await loadInstitutionOfferingsCore(institutionCode, true, offeringCode, key, schemeCode);
    for (const offering of result.offerings) {
      const period = resolveAcademicPeriod(offering, key, schemeCode);
      offering.subjects = subjectsInPeriod(offering, period);
    }
    return result;
  }
);

/**
 * Resolves the active parent university for an affiliated college (or null if none).
 * Throws on PostgREST/network error so callers fail closed instead of dropping parent context.
 * Wrapped in React.cache so repeated calls in a single request are free.
 */
export const resolveParentUniversityForInstitution = cacheFn(
  async function resolveParentUniversityForInstitution(institutionId) {
    if (!institutionId || typeof institutionId !== 'string') return null;

    const today = new Date().toISOString().slice(0, 10);
    const { data: rel, error } = await supabasePublic
      .from('institution_relationships')
      .select(`
        parent:institutions!institution_relationships_parent_institution_id_fkey(
          id,
          code,
          name,
          short_name,
          institution_type,
          is_active
        )
      `)
      .eq('child_institution_id', institutionId)
      .eq('relationship_type', 'affiliated_to')
      .lte('valid_from', today)
      .or(`valid_until.is.null,valid_until.gt.${today}`)
      .limit(1)
      .maybeSingle();

    if (error) {
      throw error;
    }
    if (!rel?.parent || !rel.parent.is_active || rel.parent.institution_type !== 'university') return null;
    return rel.parent;
  }
);
