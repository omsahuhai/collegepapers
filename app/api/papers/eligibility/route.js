import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { writeAuditLog } from '../../../../lib/papers-storage.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { mapDatabaseError, UUID_REGEX } from '../../../../lib/admin-auth.js';
import {
  canRoleManageInstitutionPaper,
  validateStudentCategoriesForExam,
} from '../../../../lib/admin/paper-guards.js';
import { revalidatePublicCatalogue } from '../../../../lib/cache/public-cache.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

async function handleUpdateEligibility(request) {
  try {
    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;
    const { userId, roles: userRoles } = auth;

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const { paper_id, student_categories } = body;
    if (!paper_id || !UUID_REGEX.test(paper_id)) {
      return NextResponse.json(
        { error: "Field 'paper_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    if (!Array.isArray(student_categories) || student_categories.length === 0) {
      return NextResponse.json(
        { error: "Field 'student_categories' must be a non-empty array of 'regular' and/or 'private'." },
        { status: 400 }
      );
    }

    const { data: paper, error: fetchErr } = await supabase
      .from('papers')
      .select('id, conducting_institution_id, examination_category:examination_categories(category_code)')
      .eq('id', paper_id)
      .maybeSingle();

    if (fetchErr || !paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    if (!canRoleManageInstitutionPaper(userRoles, paper.conducting_institution_id)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient administrative privileges for this institution.' },
        { status: 403 }
      );
    }

    const categoryCode = paper.examination_category?.category_code || 'semester_exam';
    const check = validateStudentCategoriesForExam(student_categories, categoryCode);
    if (!check.valid) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }
    const nextCategories = check.categories;

    const { data: existingRows = [], error: existErr } = await supabase
      .from('paper_student_categories')
      .select('student_category')
      .eq('paper_id', paper_id);

    if (existErr) {
      return NextResponse.json({ error: 'Failed loading existing eligibility categories.' }, { status: 500 });
    }

    const beforeCategories = (existingRows || []).map((r) => r.student_category).sort();
    const nextSorted = [...nextCategories].sort();

    const toInsert = nextSorted.filter((c) => !beforeCategories.includes(c));
    const toDelete = beforeCategories.filter((c) => !nextSorted.includes(c));

    // Insert additions first so published papers never temporarily drop to 0 eligibility rows
    if (toInsert.length > 0) {
      const { error: insErr } = await supabase
        .from('paper_student_categories')
        .insert(toInsert.map((sc) => ({ paper_id, student_category: sc })));
      if (insErr) {
        const mapped = mapDatabaseError(insErr);
        return NextResponse.json({ error: mapped.error }, { status: mapped.status || 400 });
      }
    }

    if (toDelete.length > 0) {
      const { error: delErr } = await supabase
        .from('paper_student_categories')
        .delete()
        .eq('paper_id', paper_id)
        .in('student_category', toDelete);
      if (delErr) {
        const mapped = mapDatabaseError(delErr);
        return NextResponse.json({ error: mapped.error }, { status: mapped.status || 400 });
      }
    }

    await revalidatePublicCatalogue();

    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_ELIGIBILITY_UPDATED',
      entityId: paper_id,
      beforeData: { student_categories: beforeCategories },
      afterData: { student_categories: nextSorted },
    });

    return NextResponse.json({
      success: true,
      paper_id,
      student_categories: nextSorted,
    });
  } catch (err) {
    console.error('Eligibility route exception:', err);
    return NextResponse.json({ error: 'Internal server error updating student eligibility.' }, { status: 500 });
  }
}

export async function POST(request) {
  return handleUpdateEligibility(request);
}

export async function PATCH(request) {
  return handleUpdateEligibility(request);
}
