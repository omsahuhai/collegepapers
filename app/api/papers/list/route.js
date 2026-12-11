import { requireFeatures } from '@/lib/feature-gate-response.js';
import { NextResponse } from 'next/server';
import { listVisiblePapersForStudent } from '../../../../lib/data/papers.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/papers/list
 * Student-facing, unauthenticated, read-only endpoint for question papers.
 */
export async function GET(request) {
  const featureError = await requireFeatures(['previous_year_papers']);
  if (featureError) return featureError;
  try {
    const { searchParams } = new URL(request.url);
    const result = await listVisiblePapersForStudent({
      institutionId: searchParams.get('institution_id'),
      studentCategory: searchParams.get('student_category'),
      offeringId: searchParams.get('offering_id'),
      programId: searchParams.get('program_id'),
      schemeId: searchParams.get('scheme_id'),
      semesterId: searchParams.get('semester_id'),
      subjectId: searchParams.get('subject_id'),
      examinationCategory: searchParams.get('examination_category'),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      success: true,
      count: result.papers.length,
      papers: result.papers,
    });
  } catch (err) {
    console.error('Unexpected error in GET /api/papers/list:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
