import 'server-only';
import { supabasePublic } from '../supabase-public.js';

/**
 * Lists all active verified institutions for the directory / home page.
 * Uses the anonymous Supabase client subject to public RLS policies.
 * Matches the shape expected by app/page.js and SelectionCard.
 */
export async function listInstitutions() {
  const { data, error } = await supabasePublic
    .from('institutions')
    .select('id, name, short_name, code, logo_url, district, state')
    .eq('is_active', true)
    .order('name', { ascending: true });

  return { data: data || [], error };
}

/**
 * Retrieves an active institution and its published offerings and subjects.
 * Resolves curriculum subjects through offering_scheme_adoptions + scheme_subjects
 * as well as offering_local_subjects.
 * Uses the anonymous Supabase client subject to public RLS policies.
 * Matches the shape expected by app/institutions/[institution]/page.js.
 */
export async function getInstitutionWithOfferings(institutionCode) {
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

  // 2. Fetch offerings with program and institution metadata + adoptions
  const { data: rawOfferings, error: offError } = await supabasePublic
    .from('institution_course_offerings')
    .select(`
      id,
      code,
      display_name,
      is_active,
      academic_programs(name, code, award_name, degree_level),
      awarding_institution:institutions!institution_course_offerings_awarding_institution_id_fkey(name, code),
      examination_authority:institutions!institution_course_offerings_examination_authority_id_fkey(name, code),
      adoptions:offering_scheme_adoptions(
        id,
        is_current,
        batch_start,
        academic_scheme_id,
        academic_schemes(id, name, code)
      )
    `)
    .eq('institution_id', institution.id)
    .eq('is_active', true)
    .order('display_name');

  if (offError) {
    return {
      data: null,
      institution,
      offerings: [],
      error: offError,
    };
  }

  const offerings = rawOfferings || [];
  if (offerings.length === 0) {
    return {
      data: { institution, offerings: [] },
      institution,
      offerings: [],
      error: null,
    };
  }

  // 3. Collect scheme IDs and offering IDs
  const offeringIds = offerings.map((o) => o.id);
  const schemeIdsSet = new Set();
  offerings.forEach((o) => {
    (o.adoptions || []).forEach((a) => {
      if (a.academic_scheme_id) schemeIdsSet.add(a.academic_scheme_id);
    });
  });
  const schemeIds = Array.from(schemeIdsSet);

  // 4. Fetch scheme subjects (for adopted schemes)
  let schemeSubjects = [];
  if (schemeIds.length > 0) {
    const { data: sSubjs, error: sErr } = await supabasePublic
      .from('scheme_subjects')
      .select(`
        id,
        academic_scheme_id,
        semester_id,
        subject_code,
        subject_name,
        subject_type,
        credits,
        semester:semesters(id, semester_number, name, academic_scheme_id)
      `)
      .in('academic_scheme_id', schemeIds)
      .eq('is_active', true)
      .order('subject_name');

    if (!sErr && sSubjs) {
      schemeSubjects = sSubjs;
    }
  }

  // 5. Fetch local subjects (for offerings)
  let localSubjects = [];
  if (offeringIds.length > 0) {
    const { data: lSubjs, error: lErr } = await supabasePublic
      .from('offering_local_subjects')
      .select(`
        id,
        institution_course_offering_id,
        semester_id,
        subject_code,
        subject_name,
        subject_type,
        credits,
        semester:semesters(id, semester_number, name)
      `)
      .in('institution_course_offering_id', offeringIds)
      .eq('is_active', true)
      .order('subject_name');

    if (!lErr && lSubjs) {
      localSubjects = lSubjs;
    }
  }

  // 6. Group subjects into each offering
  const groupedOfferings = offerings.map((offering) => {
    const adoptions = offering.adoptions || [];
    const currentAdoption = adoptions.find((a) => a.is_current) || adoptions[0];
    const academicSchemes = currentAdoption?.academic_schemes || null;

    const offeringSchemeIds = new Set(adoptions.map((a) => a.academic_scheme_id).filter(Boolean));

    // Scheme subjects adopted by this offering
    const matchingSchemeSubjects = schemeSubjects
      .filter((s) => offeringSchemeIds.has(s.academic_scheme_id))
      .map((s) => ({
        id: s.id,
        institution_course_offering_id: offering.id,
        subject_code: s.subject_code,
        subject_name: s.subject_name,
        subject_type: s.subject_type,
        credits: s.credits,
        semester: s.semester,
        is_local: false,
      }));

    // Local subjects created specifically for this offering
    const matchingLocalSubjects = localSubjects
      .filter((s) => s.institution_course_offering_id === offering.id)
      .map((s) => ({
        id: s.id,
        institution_course_offering_id: offering.id,
        subject_code: s.subject_code,
        subject_name: s.subject_name,
        subject_type: s.subject_type,
        credits: s.credits,
        semester: s.semester,
        is_local: true,
      }));

    const allOfferingSubjects = [...matchingSchemeSubjects, ...matchingLocalSubjects].sort((a, b) =>
      a.subject_name.localeCompare(b.subject_name)
    );

    return {
      id: offering.id,
      code: offering.code,
      display_name: offering.display_name,
      academic_programs: offering.academic_programs,
      academic_schemes: academicSchemes,
      awarding_institution: offering.awarding_institution,
      examination_authority: offering.examination_authority,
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
}
