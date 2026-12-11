import 'server-only';
import { NextResponse } from 'next/server';
import { supabase } from '../supabase.js';
import { UUID_REGEX } from '../admin-auth.js';
import { writeAdminAuditLog } from './audit.js';
import { removeManagedInstitutionLogoByUrl } from './institution-logo-storage.js';
import { requireApiAdminSession } from './session.js';
import {
  canWriteGlobalCurriculum,
  canWriteInstitutionCurriculum,
  CURRICULUM_INSTITUTION_WRITE_ROLES,
  evaluateSafeCatalogueDelete,
} from './institution-guards.js';

const GLOBAL_DELETE_TYPES = new Set([
  'institution',
  'program',
  'scheme',
  'semester',
  'scheme_subject',
]);

const ENTITY_CONFIG = {
  institution: {
    table: 'institutions',
    label: 'institution',
    action: 'INSTITUTION_DELETED',
    select: '*',
    getExpectedName: (r) => r.name || r.code,
    getAuditInstitutionId: (r) => r.id,
  },
  program: {
    table: 'academic_programs',
    label: 'academic program',
    action: 'PROGRAM_DELETED',
    select: '*',
    getExpectedName: (r) => r.name || r.code,
    getAuditInstitutionId: () => null,
  },
  scheme: {
    table: 'academic_schemes',
    label: 'academic scheme',
    action: 'SCHEME_DELETED',
    select: '*',
    getExpectedName: (r) => r.name || r.code,
    getAuditInstitutionId: (r) => r.authority_institution_id || null,
  },
  semester: {
    table: 'semesters',
    label: 'semester',
    action: 'SEMESTER_DELETED',
    select: '*',
    getExpectedName: (r) => r.name || `Semester ${r.semester_number}`,
    getAuditInstitutionId: () => null,
  },
  scheme_subject: {
    table: 'scheme_subjects',
    label: 'scheme subject',
    action: 'SUBJECT_DELETED',
    select: '*',
    getExpectedName: (r) => r.subject_name || r.subject_code,
    getAuditInstitutionId: () => null,
  },
  offering: {
    table: 'institution_course_offerings',
    label: 'course offering',
    action: 'OFFERING_DELETED',
    select: '*',
    getExpectedName: (r) => r.display_name || r.code,
    getTargetInstitutionId: (r) => r.institution_id,
    getAuditInstitutionId: (r) => r.institution_id,
  },
  scheme_adoption: {
    table: 'offering_scheme_adoptions',
    label: 'scheme adoption',
    action: 'SCHEME_ADOPTION_DELETED',
    select:
      '*, scheme:academic_schemes(id, name, code), offering:institution_course_offerings(id, institution_id, academic_program_id)',
    getExpectedName: (r) => r.scheme?.name || r.scheme?.code || `${r.batch_start}`,
    getTargetInstitutionId: (r) => r.offering?.institution_id || null,
    getAuditInstitutionId: (r) => r.offering?.institution_id || null,
  },
  local_subject: {
    table: 'offering_local_subjects',
    label: 'local elective subject',
    action: 'LOCAL_SUBJECT_DELETED',
    select: '*, offering:institution_course_offerings(id, institution_id)',
    getExpectedName: (r) => r.subject_name || r.subject_code,
    getTargetInstitutionId: (r) => r.offering?.institution_id || null,
    getAuditInstitutionId: (r) => r.offering?.institution_id || null,
  },
  assessment_type: {
    table: 'assessment_types',
    label: 'assessment type',
    action: 'ASSESSMENT_TYPE_DELETED',
    select: '*',
    getExpectedName: (r) => r.name || r.code,
    getTargetInstitutionId: (r) => r.institution_id,
    getAuditInstitutionId: (r) => r.institution_id,
  },
};

async function countTable(table, applyFilter) {
  let query = supabase.from(table).select('*', { count: 'exact', head: true });
  query = applyFilter(query);
  const { count, error } = await query;
  if (error) {
    throw new Error(`Dependency count failed on ${table}: ${error.message}`);
  }
  return count || 0;
}

export async function getExactCatalogueDependencies(entityType, existing) {
  const id = existing.id;

  switch (entityType) {
    case 'institution': {
      const [
        relationships,
        authored_schemes,
        offerings,
        awarding_or_exam_offerings,
        assessment_types,
        papers,
        comparison_groups,
        visibility_overrides,
        admin_roles,
      ] = await Promise.all([
        countTable('institution_relationships', (q) =>
          q.or(`parent_institution_id.eq.${id},child_institution_id.eq.${id}`)
        ),
        countTable('academic_schemes', (q) => q.eq('authority_institution_id', id)),
        countTable('institution_course_offerings', (q) => q.eq('institution_id', id)),
        countTable('institution_course_offerings', (q) =>
          q.or(`awarding_institution_id.eq.${id},examination_authority_id.eq.${id}`)
        ),
        countTable('assessment_types', (q) => q.eq('institution_id', id)),
        countTable('papers', (q) => q.eq('conducting_institution_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('conducting_institution_id', id)),
        countTable('paper_institution_visibility', (q) => q.eq('institution_id', id)),
        countTable('admin_roles', (q) => q.eq('institution_id', id)),
      ]);
      return {
        relationships,
        authored_schemes,
        offerings,
        awarding_or_exam_offerings,
        assessment_types,
        papers,
        comparison_groups,
        visibility_overrides,
        admin_roles,
      };
    }

    case 'program': {
      const [schemes, offerings, papers, comparison_groups] = await Promise.all([
        countTable('academic_schemes', (q) => q.eq('academic_program_id', id)),
        countTable('institution_course_offerings', (q) => q.eq('academic_program_id', id)),
        countTable('papers', (q) => q.eq('academic_program_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('academic_program_id', id)),
      ]);
      return { schemes, offerings, papers, comparison_groups };
    }

    case 'scheme': {
      const [semesters, scheme_subjects, adoptions, papers, comparison_groups] = await Promise.all([
        countTable('semesters', (q) => q.eq('academic_scheme_id', id)),
        countTable('scheme_subjects', (q) => q.eq('academic_scheme_id', id)),
        countTable('offering_scheme_adoptions', (q) => q.eq('academic_scheme_id', id)),
        countTable('papers', (q) => q.eq('academic_scheme_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('academic_scheme_id', id)),
      ]);
      return { semesters, scheme_subjects, adoptions, papers, comparison_groups };
    }

    case 'semester': {
      const [scheme_subjects, local_subjects, papers, comparison_groups] = await Promise.all([
        countTable('scheme_subjects', (q) => q.eq('semester_id', id)),
        countTable('offering_local_subjects', (q) => q.eq('semester_id', id)),
        countTable('papers', (q) => q.eq('semester_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('semester_id', id)),
      ]);
      return { scheme_subjects, local_subjects, papers, comparison_groups };
    }

    case 'scheme_subject': {
      const [papers, comparison_groups] = await Promise.all([
        countTable('papers', (q) => q.eq('scheme_subject_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('scheme_subject_id', id)),
      ]);
      return { papers, comparison_groups };
    }

    case 'offering': {
      const [adoptions, local_subjects, papers, comparison_groups] = await Promise.all([
        countTable('offering_scheme_adoptions', (q) => q.eq('institution_course_offering_id', id)),
        countTable('offering_local_subjects', (q) => q.eq('institution_course_offering_id', id)),
        countTable('papers', (q) =>
          q
            .eq('conducting_institution_id', existing.institution_id)
            .eq('academic_program_id', existing.academic_program_id)
        ),
        countTable('paper_comparison_groups', (q) =>
          q
            .eq('conducting_institution_id', existing.institution_id)
            .eq('academic_program_id', existing.academic_program_id)
        ),
      ]);
      return { adoptions, local_subjects, papers, comparison_groups };
    }

    case 'scheme_adoption': {
      const instId = existing.offering?.institution_id;
      const progId = existing.offering?.academic_program_id;
      if (!instId || !progId) return {};
      const [papers, comparison_groups] = await Promise.all([
        countTable('papers', (q) =>
          q
            .eq('conducting_institution_id', instId)
            .eq('academic_program_id', progId)
            .eq('academic_scheme_id', existing.academic_scheme_id)
        ),
        countTable('paper_comparison_groups', (q) =>
          q
            .eq('conducting_institution_id', instId)
            .eq('academic_program_id', progId)
            .eq('academic_scheme_id', existing.academic_scheme_id)
        ),
      ]);
      return { papers, comparison_groups };
    }

    case 'local_subject': {
      const [papers, comparison_groups] = await Promise.all([
        countTable('papers', (q) => q.eq('offering_local_subject_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('offering_local_subject_id', id)),
      ]);
      return { papers, comparison_groups };
    }

    case 'assessment_type': {
      const [papers, comparison_groups] = await Promise.all([
        countTable('papers', (q) => q.eq('assessment_type_id', id)),
        countTable('paper_comparison_groups', (q) => q.eq('assessment_type_id', id)),
      ]);
      return { papers, comparison_groups };
    }

    default:
      throw new Error(`Unsupported entityType: ${entityType}`);
  }
}

/**
 * Unified server DELETE handler for all 9 catalogue entity types.
 * Enforces role scope, live FK dependency counts (zero required), typed-name confirmation,
 * hard delete, and full beforeData snapshot in audit_logs.
 */
export async function handleCatalogueDeleteRequest(request, entityType) {
  const cfg = ENTITY_CONFIG[entityType];
  if (!cfg) {
    return NextResponse.json({ error: 'Unknown entity type.' }, { status: 400 });
  }

  const allowedRoles = GLOBAL_DELETE_TYPES.has(entityType)
    ? ['super_admin']
    : CURRICULUM_INSTITUTION_WRITE_ROLES;

  const auth = await requireApiAdminSession(request, { allowedRoles });
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  let body = {};
  try {
    body = await request.json();
  } catch {
    // Allow query-param based DELETE without body as fallback
  }

  const id = body?.id || searchParams.get('id');
  const confirmName = body?.confirm_name ?? searchParams.get('confirm_name') ?? '';

  if (!id || !UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Parameter 'id' is required and must be a valid UUID." },
      { status: 400 }
    );
  }

  const { data: existing, error: fetchErr } = await supabase
    .from(cfg.table)
    .select(cfg.select)
    .eq('id', id)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: `${cfg.label} not found.` }, { status: 404 });
  }

  // Enforce strict role scoping before exposing counts or mutating
  if (GLOBAL_DELETE_TYPES.has(entityType)) {
    if (!canWriteGlobalCurriculum(auth)) {
      return NextResponse.json(
        { error: 'Forbidden: Only super_admin may delete global catalogue records.' },
        { status: 403 }
      );
    }
  } else {
    const targetInstId = cfg.getTargetInstitutionId(existing);
    if (!canWriteInstitutionCurriculum(auth, targetInstId)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient privileges for this institution.' },
        { status: 403 }
      );
    }
  }

  const dependencies = await getExactCatalogueDependencies(entityType, existing);
  const expectedName = cfg.getExpectedName(existing);

  const guard = evaluateSafeCatalogueDelete({
    entityLabel: cfg.label,
    existing,
    dependencies,
    confirmName,
    expectedName,
  });

  if (!guard.allowed) {
    return NextResponse.json(
      {
        error: guard.error,
        dependencies,
        blockers: guard.blockers || [],
        expected_name: guard.expectedName || expectedName,
      },
      { status: guard.status || 409 }
    );
  }

  const { error: delErr } = await supabase.from(cfg.table).delete().eq('id', id);
  if (delErr) {
    return NextResponse.json(
      { error: `Database blocked delete: ${delErr.message}` },
      { status: 409 }
    );
  }

  if (entityType === 'institution' && existing.logo_url) {
    await removeManagedInstitutionLogoByUrl(existing.logo_url);
  }

  await writeAdminAuditLog({
    actorUserId: auth.userId,
    institutionId: cfg.getAuditInstitutionId(existing),
    action: cfg.action,
    entityType: cfg.table,
    entityId: id,
    beforeData: existing,
    afterData: null,
  });

  return NextResponse.json({
    success: true,
    deleted_id: id,
    entity_type: cfg.table,
  });
}
