import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' };

function applyNullableEq(query, column, value) {
  return value === null || value === undefined ? query.is(column, null) : query.eq(column, value);
}

async function loadPaperGroupAnalytics(paper) {
  if (!paper) return null;

  let groupQuery = supabase
    .from('paper_comparison_groups')
    .select('id, needs_recompute, last_computed_at')
    .eq('conducting_institution_id', paper.conducting_institution_id)
    .eq('examination_category_id', paper.examination_category_id)
    .eq('academic_program_id', paper.academic_program_id)
    .eq('academic_scheme_id', paper.academic_scheme_id)
    .eq('semester_id', paper.semester_id);

  groupQuery = applyNullableEq(groupQuery, 'scheme_subject_id', paper.scheme_subject_id);
  groupQuery = applyNullableEq(groupQuery, 'offering_local_subject_id', paper.offering_local_subject_id);
  groupQuery = applyNullableEq(groupQuery, 'assessment_type_id', paper.assessment_type_id);

  const { data: groupRow } = await groupQuery.maybeSingle();
  if (!groupRow) return null;

  const { data: analytics } = await supabase
    .from('group_analytics')
    .select('schema_version, topic_frequency, marks_distribution, year_trends, pattern_changes, computed_at')
    .eq('comparison_group_id', groupRow.id)
    .maybeSingle();

  return analytics || null;
}

export async function GET(request) {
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

    const groupAnalytics = await loadPaperGroupAnalytics(paper);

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
