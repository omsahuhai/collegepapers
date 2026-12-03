import 'server-only';
import { supabase } from '../supabase.js';
import { INSTITUTION_TYPES } from './institution-guards.js';

function emptyDependencies() {
  return {
    publishedPapers: 0,
    totalPapers: 0,
    offerings: 0,
    authoritySchemes: 0,
    awardingOrExamOfferings: 0,
    parentRelationships: 0,
    activeChildAffiliations: 0,
  };
}

export async function getInstitutionDependencies(institutionId) {
  const today = new Date().toISOString().slice(0, 10);

  const [
    { count: totalPapers, error: pErr },
    { count: publishedPapers, error: pubErr },
    { count: offerings, error: offErr },
    { count: authoritySchemes, error: schErr },
    { count: awardingOrExamOfferings, error: awErr },
    { count: parentRelationships, error: prErr },
    { data: childAffs, error: caErr },
  ] = await Promise.all([
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('conducting_institution_id', institutionId),
    supabase
      .from('papers')
      .select('id', { count: 'exact', head: true })
      .eq('conducting_institution_id', institutionId)
      .eq('is_published', true),
    supabase
      .from('institution_course_offerings')
      .select('id', { count: 'exact', head: true })
      .eq('institution_id', institutionId),
    supabase
      .from('academic_schemes')
      .select('id', { count: 'exact', head: true })
      .eq('authority_institution_id', institutionId),
    supabase
      .from('institution_course_offerings')
      .select('id', { count: 'exact', head: true })
      .or(
        `awarding_institution_id.eq.${institutionId},examination_authority_id.eq.${institutionId}`
      ),
    supabase
      .from('institution_relationships')
      .select('id', { count: 'exact', head: true })
      .eq('parent_institution_id', institutionId),
    supabase
      .from('institution_relationships')
      .select('id, valid_from, valid_until')
      .eq('child_institution_id', institutionId)
      .eq('relationship_type', 'affiliated_to'),
  ]);

  if (pErr || pubErr || offErr || schErr || awErr || prErr || caErr) {
    throw new Error('Failed inspecting institution downstream dependencies.');
  }

  const activeChildAffiliations = (childAffs || []).filter(
    (rel) =>
      rel.valid_from <= today && (!rel.valid_until || rel.valid_until > today)
  ).length;

  return {
    publishedPapers: publishedPapers || 0,
    totalPapers: totalPapers || 0,
    offerings: offerings || 0,
    authoritySchemes: authoritySchemes || 0,
    awardingOrExamOfferings: awardingOrExamOfferings || 0,
    parentRelationships: parentRelationships || 0,
    activeChildAffiliations,
  };
}

async function computeAllDependenciesMap(institutionIds) {
  const map = {};
  for (const id of institutionIds) {
    map[id] = emptyDependencies();
  }
  if (institutionIds.length === 0) return map;

  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: papers },
    { data: offerings },
    { data: schemes },
    { data: rels },
  ] = await Promise.all([
    supabase
      .from('papers')
      .select('conducting_institution_id, is_published')
      .in('conducting_institution_id', institutionIds),
    supabase
      .from('institution_course_offerings')
      .select('institution_id, awarding_institution_id, examination_authority_id'),
    supabase
      .from('academic_schemes')
      .select('authority_institution_id')
      .in('authority_institution_id', institutionIds),
    supabase
      .from('institution_relationships')
      .select('parent_institution_id, child_institution_id, relationship_type, valid_from, valid_until'),
  ]);

  for (const p of papers || []) {
    const entry = map[p.conducting_institution_id];
    if (!entry) continue;
    entry.totalPapers += 1;
    if (p.is_published) entry.publishedPapers += 1;
  }

  for (const o of offerings || []) {
    if (map[o.institution_id]) {
      map[o.institution_id].offerings += 1;
    }
    const authTargets = new Set(
      [o.awarding_institution_id, o.examination_authority_id].filter(Boolean)
    );
    for (const target of authTargets) {
      if (map[target]) {
        map[target].awardingOrExamOfferings += 1;
      }
    }
  }

  for (const s of schemes || []) {
    if (map[s.authority_institution_id]) {
      map[s.authority_institution_id].authoritySchemes += 1;
    }
  }

  for (const r of rels || []) {
    if (map[r.parent_institution_id]) {
      map[r.parent_institution_id].parentRelationships += 1;
    }
    if (
      map[r.child_institution_id] &&
      r.relationship_type === 'affiliated_to' &&
      r.valid_from <= today &&
      (!r.valid_until || r.valid_until > today)
    ) {
      map[r.child_institution_id].activeChildAffiliations += 1;
    }
  }

  return map;
}

const INSTITUTION_FIELDS =
  'id, code, name, institution_type, short_name, logo_url, website_url, address, district, state, country_code, is_active, created_at, updated_at';

const RELATIONSHIP_SELECT = `
  id,
  parent_institution_id,
  child_institution_id,
  relationship_type,
  valid_from,
  valid_until,
  created_at,
  parent:institutions!institution_relationships_parent_institution_id_fkey(id, code, name, short_name, institution_type),
  child:institutions!institution_relationships_child_institution_id_fkey(id, code, name, short_name, institution_type)
`;

/**
 * Data-access-layer loader for Institutions & Relationships.
 * Enforces strict single-institution boundary for institution_admin (read-only)
 * and rejects paper_editor.
 */
export async function listInstitutionsForSession(
  session,
  { type = '', q = '' } = {}
) {
  if (!session || session.status !== 'authorized') {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }

  if (session.role === 'institution_admin') {
    if (!session.institutionId) {
      return {
        allowed: false,
        status: 403,
        error: 'Forbidden: Missing institution scope.',
      };
    }

    const [{ data: ownInst, error: instErr }, { data: ownRels, error: relErr }, deps] =
      await Promise.all([
        supabase
          .from('institutions')
          .select(INSTITUTION_FIELDS)
          .eq('id', session.institutionId)
          .maybeSingle(),
        supabase
          .from('institution_relationships')
          .select(RELATIONSHIP_SELECT)
          .or(
            `parent_institution_id.eq.${session.institutionId},child_institution_id.eq.${session.institutionId}`
          )
          .order('valid_from', { ascending: false }),
        getInstitutionDependencies(session.institutionId),
      ]);

    if (instErr || relErr) {
      throw new Error('Failed loading scoped institution data.');
    }

    return {
      allowed: true,
      readOnly: true,
      institutions: ownInst ? [ownInst] : [],
      relationships: ownRels || [],
      dependenciesById: ownInst ? { [ownInst.id]: deps } : {},
    };
  }

  if (session.role !== 'super_admin') {
    return {
      allowed: false,
      status: 403,
      error: 'Forbidden: Insufficient administrative privileges.',
    };
  }

  let instQuery = supabase
    .from('institutions')
    .select(INSTITUTION_FIELDS)
    .order('name', { ascending: true });

  const cleanType = (type || '').trim();
  if (cleanType && INSTITUTION_TYPES.includes(cleanType)) {
    instQuery = instQuery.eq('institution_type', cleanType);
  }

  const cleanQ = (q || '').trim();
  if (cleanQ) {
    const safeQ = cleanQ.replace(/[%(),]/g, '');
    if (safeQ) {
      instQuery = instQuery.or(
        `name.ilike.%${safeQ}%,code.ilike.%${safeQ}%,short_name.ilike.%${safeQ}%,district.ilike.%${safeQ}%`
      );
    }
  }

  const [{ data: institutions, error: instErr }, { data: relationships, error: relErr }] =
    await Promise.all([
      instQuery,
      supabase
        .from('institution_relationships')
        .select(RELATIONSHIP_SELECT)
        .order('valid_from', { ascending: false }),
    ]);

  if (instErr || relErr) {
    throw new Error('Failed loading institutions and relationships.');
  }

  const instList = institutions || [];
  const dependenciesById = await computeAllDependenciesMap(
    instList.map((i) => i.id)
  );

  return {
    allowed: true,
    readOnly: false,
    institutions: instList,
    relationships: relationships || [],
    dependenciesById,
  };
}
