import { requireFeatures } from '@/lib/feature-gate-response.js';
import { NextResponse } from 'next/server';
import { resolvePublicPaperById } from '../../../../lib/data/public-paper.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/papers/by-id?id=<uuid>&student_category=regular|private
 *
 * Lightweight bookmark-migration resolver. Strictly enforces
 * is_paper_visible_to_institution via resolvePublicPaperById.
 */
export async function GET(request) {
  const featureError = await requireFeatures(['previous_year_papers']);
  if (featureError) return featureError;
  try {
    const { searchParams } = new URL(request.url);
    const paperId = searchParams.get('id');
    const studentCategory = (searchParams.get('student_category') || 'regular').toLowerCase();

    const result = await resolvePublicPaperById(paperId, studentCategory);
    if (!result.found) {
      const body = result.code
        ? { found: false, code: result.code, reason: result.reason }
        : result.error
          ? { error: result.error }
          : { found: false, reason: result.reason };
      return NextResponse.json(body, { status: result.status });
    }

    return NextResponse.json({
      found: true,
      paper: result.paper,
    });
  } catch (err) {
    console.error('GET /api/papers/by-id exception:', err);
    return NextResponse.json({ found: false, reason: 'Internal server error.' }, { status: 500 });
  }
}
