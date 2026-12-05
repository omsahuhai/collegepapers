import 'server-only';
import { supabasePublic } from '../supabase-public.js';

/**
 * Lists all active verified top-level institutions (universities & autonomous colleges)
 * for the directory / home page.
 * Uses the anonymous Supabase client subject to public RLS policies.
 * Matches the shape expected by app/page.js and SelectionCard.
 */
export async function listInstitutions() {
  const { data, error } = await supabasePublic
    .from('institutions')
    .select('id, name, short_name, code, logo_url, district, state, institution_type')
    .in('institution_type', ['university', 'autonomous_college'])
    .eq('is_active', true)
    .order('name', { ascending: true });

  return { data: data || [], error };
}

/**
 * Lists active affiliated colleges and direct campus offerings for a given university.
 * Time-bounded: valid_from <= CURRENT_DATE and (valid_until IS NULL or valid_until > CURRENT_DATE).
 * Uses the anonymous Supabase client subject to public RLS policies.
 * Matches the shape expected by app/institutions/[institution]/colleges/page.js.
 */
export async function listAffiliatedColleges(universityCode) {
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
    .eq('is_active', true)
    .maybeSingle();

  if (uniError || !university) {
    return {
      university: null,
      colleges: [],
      universityOfferings: [],
      hasUniversityOfferings: false,
      error: uniError || new Error(`University '${universityCode}' not found`),
    };
  }

  // 2. Fetch active affiliated colleges
  const today = new Date().toISOString().slice(0, 10);
  const { data: rels, error: relsError } = await supabasePublic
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
    .or(`valid_until.is.null,valid_until.gt.${today}`);

  if (relsError) {
    return {
      university,
      colleges: [],
      universityOfferings: [],
      hasUniversityOfferings: false,
      error: relsError,
    };
  }

  const colleges = (rels || [])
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
    .sort((a, b) => a.name.localeCompare(b.name));

  // 3. Resolve direct university offerings
  const { data: directOfferings, error: offError } = await supabasePublic
    .from('institution_course_offerings')
    .select('id, code, display_name, is_active')
    .eq('institution_id', university.id)
    .eq('is_active', true);

  const universityOfferings = directOfferings || [];
  const hasUniversityOfferings = universityOfferings.length > 0;

  return {
    university,
    colleges,
    universityOfferings,
    hasUniversityOfferings,
    error: offError || null,
  };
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

/**
 * Resolves the active parent university for an affiliated college (or null if none).
 * Used to build accurate breadcrumbs and Back navigation on student funnel pages.
 */
export async function resolveParentUniversityForInstitution(institutionId) {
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

  if (error || !rel?.parent || !rel.parent.is_active) return null;
  return rel.parent;
}
