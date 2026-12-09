import { requireFeatures } from '@/lib/feature-gate-response.js';
import { NextResponse } from 'next/server';
import { getClientIp } from '@/lib/validation.js';
import {
  VISITOR_COOKIE_NAME,
  answerAssistantQuestion,
} from '@/lib/ai/assistant.js';
import { isAiPaused } from '@/lib/ai/pause-state.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function POST(request) {
  const featureError = await requireFeatures(['previous_year_papers', 'ai_student_assistant']);
  if (featureError) return featureError;
  try {
    if (isAiPaused()) {
      return NextResponse.json(
        {
          ok: false,
          paused: true,
          error: 'AI is coming soon!! Specially built for your college syllabus and papers.',
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const visitorCookieId = request.cookies.get(VISITOR_COOKIE_NAME)?.value || null;
    const clientIp = getClientIp(request);

    const result = await answerAssistantQuestion({
      paperId: body.paper_id,
      institutionId: body.institution,
      category: body.category,
      question: body.question,
      visitorCookieId,
      clientIp,
    });

    const response = NextResponse.json(result.body, {
      status: result.status,
      headers: NO_STORE_HEADERS,
    });

    if (result.identityId && result.isNewCookie) {
      response.cookies.set(VISITOR_COOKIE_NAME, result.identityId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
        secure: process.env.NODE_ENV === 'production',
      });
    }

    return response;
  } catch (error) {
    console.error('AI assistant route exception:', error);
    return NextResponse.json(
      { ok: false, error: 'Unable to process AI assistant request.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
