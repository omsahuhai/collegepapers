import { requireFeatures } from '@/lib/feature-gate-response.js';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET(request) {
  const featureError = await requireFeatures(['previous_year_papers', 'ai_paper_intelligence']);
  if (featureError) return featureError;
  const { searchParams } = new URL(request.url);
  const paperId = searchParams.get('paper_id');
  const institutionId = searchParams.get('institution');
  const category = (searchParams.get('category') || '').toLowerCase();

  if (!UUID.test(paperId || '') || !UUID.test(institutionId || '') || !['regular', 'private'].includes(category)) {
    return NextResponse.json(
      { error: 'A valid paper, institution and student category are required.' },
      { status: 400 }
    );
  }

  try {
    const { data: allowed, error: eligibilityError } = await supabase.rpc('is_paper_visible_to_institution', {
      p_paper_id: paperId,
      p_institution_id: institutionId,
      p_student_category: category,
    });
    if (eligibilityError) {
      return NextResponse.json({ error: 'Unable to verify paper eligibility.' }, { status: 503 });
    }
    if (allowed !== true) {
      return NextResponse.json({ error: 'Paper is not available in this academic context.' }, { status: 403 });
    }

    const { data: paper, error: paperError } = await supabase
      .from('papers')
      .select(
        'id, conducting_institution_id, examination_category_id, academic_program_id, academic_scheme_id, semester_id, scheme_subject_id, offering_local_subject_id, assessment_type_id'
      )
      .eq('id', paperId)
      .eq('is_published', true)
      .maybeSingle();

    if (paperError) throw paperError;
    if (!paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    const { data: intelligence, error } = await supabase
      .from('paper_intelligence')
      .select(
        'id, status, summary, syllabus_weightage, topic_frequency, model_name, prompt_version, document_quality, processed_at'
      )
      .eq('paper_id', paperId)
      .maybeSingle();

    if (error) throw error;

    // Graceful pending/unprocessed state (never a live Gemini call)
    if (!intelligence || intelligence.status !== 'completed') {
      return NextResponse.json(
        {
          cached: false,
          ready: false,
          status: intelligence?.status || 'pending',
          message: 'Pre-computed AI analysis is not ready for this paper yet.',
          intelligence: null,
          questions: [],
          group_analytics: null,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const { data: questions, error: questionsError } = await supabase
      .from('paper_questions')
      .select(
        'id, parent_question_id, or_group_id, question_number, question_text, marks, section_label, unit_reference, topic_tags, display_order, question_type, extra_data, metadata'
      )
      .eq('paper_intelligence_id', intelligence.id)
      .order('display_order', { ascending: true });
    if (questionsError) throw questionsError;

    // Stored aggregates have no complete visibility provenance.
    const groupAnalytics = null;

    return NextResponse.json(
      {
        cached: true,
        ready: true,
        status: 'completed',
        intelligence,
        questions: questions || [],
        group_analytics: groupAnalytics,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Paper analysis read failed:', error);
    return NextResponse.json({ error: 'Unable to load paper analysis.' }, { status: 500 });
  }
}
