import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../../lib/admin/session.js';
import { getAdminPapersListForSession } from '../../../../../lib/admin/papers-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/papers/admin/list
 * Lists question papers scoped to the authenticated admin's institution (or all for super_admin).
 * Supports multi-facet filtering and search.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const result = await getAdminPapersListForSession(auth, {
      institutionId: searchParams.get('institution_id') || null,
      paperId: searchParams.get('paper_id') || null,
      programId: searchParams.get('program_id') || null,
      schemeId: searchParams.get('scheme_id') || null,
      semesterId: searchParams.get('semester_id') || null,
      subjectId: searchParams.get('subject_id') || null,
      schemeSubjectId: searchParams.get('scheme_subject_id') || null,
      localSubjectId: searchParams.get('offering_local_subject_id') || null,
      examinationCategory: searchParams.get('examination_category') || null,
      examinationYear: searchParams.get('examination_year') || null,
      isPublished: searchParams.get('is_published'),
      studentCategory: searchParams.get('student_category') || null,
      q: searchParams.get('q') || '',
      limit: searchParams.get('limit') || '50',
      offset: searchParams.get('offset') || '0',
    });

    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json({
      success: true,
      total: result.total,
      limit: result.limit,
      offset: result.offset,
      papers: result.papers,
    });
  } catch (err) {
    console.error('List route exception:', err);
    return NextResponse.json({ error: 'Internal server error retrieving papers list.' }, { status: 500 });
  }
}
