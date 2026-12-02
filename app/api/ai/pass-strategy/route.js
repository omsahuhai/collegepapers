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

function resolveSubjectMeta(paper) {
  const schemeSubj = Array.isArray(paper.scheme_subjects) ? paper.scheme_subjects[0] : paper.scheme_subjects;
  const localSubj = Array.isArray(paper.offering_local_subjects)
    ? paper.offering_local_subjects[0]
    : paper.offering_local_subjects;
  const active = schemeSubj || localSubj || null;
  return {
    name: active?.subject_name || 'Subject',
    code: active?.subject_code || null,
  };
}

function buildRankedTopics(intelligence, analytics, questions) {
  const groupTopics = analytics?.topic_frequency?.topics;
  if (groupTopics && typeof groupTopics === 'object' && Object.keys(groupTopics).length > 0) {
    return Object.entries(groupTopics)
      .map(([name, info]) => ({
        name,
        score: Number(info?.question_count || 0),
        detail: `${info?.question_count || 0} question(s) across ${info?.paper_count || 1} paper(s)`,
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  const paperTopics = intelligence?.topic_frequency;
  if (paperTopics && typeof paperTopics === 'object' && Object.keys(paperTopics).length > 0) {
    return Object.entries(paperTopics)
      .map(([name, val]) => ({
        name,
        score: Number(typeof val === 'object' ? val?.count || val?.question_count || 1 : val || 1),
        detail: `${typeof val === 'object' ? val?.count || val?.question_count || 1 : val || 1} mention(s) in this paper`,
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  const tagCounts = new Map();
  for (const q of questions || []) {
    for (const tag of Array.isArray(q.topic_tags) ? q.topic_tags : []) {
      const clean = String(tag || '').trim();
      if (!clean) continue;
      tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
    }
  }
  return [...tagCounts.entries()]
    .map(([name, count]) => ({ name, score: count, detail: `${count} question(s) in this paper` }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

function buildReadOnlyStrategy({ subject, intelligence, questions, analytics, clusters, inputs }) {
  const rankedTopics = buildRankedTopics(intelligence, analytics, questions);
  const splitIdx = Math.max(1, Math.ceil(rankedTopics.length * 0.6));
  const focusTopics = rankedTopics.slice(0, splitIdx).slice(0, 6).map((t) => `${t.name} (${t.detail})`);
  const postponeTopics = rankedTopics.slice(splitIdx).slice(0, 5).map((t) => `${t.name} (${t.detail})`);

  const repeatedFromTrends = analytics?.year_trends?.repeated_questions?.top_repeated_clusters;
  let repeatedQuestions = [];
  if (Array.isArray(repeatedFromTrends) && repeatedFromTrends.length > 0) {
    repeatedQuestions = repeatedFromTrends
      .slice(0, 6)
      .map((c) => `${c.representative_question_text} (seen ${c.occurrence_count}x across ${c.years?.join(', ') || 'multiple years'})`);
  } else if (Array.isArray(clusters) && clusters.length > 0) {
    repeatedQuestions = clusters
      .slice(0, 6)
      .map((c) => c.representative_question_text)
      .filter(Boolean);
  } else {
    repeatedQuestions = (questions || [])
      .filter((q) => q.question_type !== 'group_stem')
      .slice(0, 5)
      .map((q) => `${q.question_text}${q.marks != null ? ` (${q.marks} marks)` : ''}`);
  }

  const totalHours = Number.isFinite(inputs.studyHours) ? inputs.studyHours : 4;
  const h1 = Math.max(0.5, Math.round(totalHours * 0.45 * 10) / 10);
  const h2 = Math.max(0.5, Math.round(totalHours * 0.35 * 10) / 10);
  const h3 = Math.max(0.5, Math.round((totalHours - h1 - h2) * 10) / 10);

  const revisionTimeline = [
    {
      time: `First ${h1}h`,
      task:
        focusTopics.length > 0
          ? `Revise high-frequency topics: ${focusTopics.slice(0, 2).join('; ')}.`
          : `Review core syllabus units covered in ${subject.name}.`,
    },
    {
      time: `Next ${h2}h`,
      task:
        repeatedQuestions.length > 0
          ? `Practice ${Math.min(4, repeatedQuestions.length)} recurring / high-mark question patterns from stored papers.`
          : 'Work through extracted paper questions section by section.',
    },
    {
      time: `Final ${h3}h`,
      task: 'Do a timed mock outline and quick recall pass of definitions, formulas, and diagrams.',
    },
  ];

  const marksDist = analytics?.marks_distribution || null;
  const totalPaperCount = analytics?.topic_frequency?.total_papers ?? 1;
  const yearsCovered = analytics?.year_trends?.years_covered || [];

  const examHallStrategy = [
    marksDist?.avg_marks_per_question
      ? `Observed average is ${marksDist.avg_marks_per_question} marks per question (range ${marksDist.min_marks ?? '?'}–${marksDist.max_marks ?? '?'}); budget writing time proportionally.`
      : 'Allocate writing time proportionally to the marks printed beside each question.',
    'Attempt high-confidence questions from top-frequency units first to lock in baseline marks early.',
    'Keep answers structured with clear headings, steps, and labeled diagrams where applicable.',
  ];

  return {
    strategyTitle: `${subject.name}${subject.code ? ` (${subject.code})` : ''} — Historical Study Plan`,
    hasGroupAnalytics: Boolean(analytics),
    historicalPapersCount: totalPaperCount,
    yearsCovered,
    topicsAnalyzedCount: rankedTopics.length,
    marksObserved: marksDist?.total_marks_observed ?? null,
    focusTopics,
    postponeTopics,
    repeatedQuestions,
    marksDistribution: marksDist,
    revisionTimeline,
    examHallStrategy,
    evidenceNote:
      'Built strictly from pre-computed paper and Historian group records (zero live AI generation). Historical topic frequency shows past exam patterns and never guarantees future exam questions.',
  };
}

export async function POST(request) {
  try {
    const body = await request.json();
    const paperId = body.paper_id;
    const institutionId = body.institution;
    const category = String(body.category || '').toLowerCase();
    const exam = String(body.exam || 'upcoming exam').trim().slice(0, 120);
    const studyHours = body.studyHours !== undefined ? Number(body.studyHours) : 4;
    const completed = body.completed !== undefined ? Number(body.completed) : 0;
    const goal = String(body.goal || 'Pass').trim().slice(0, 120);

    if (
      !UUID.test(paperId || '') ||
      !UUID.test(institutionId || '') ||
      !['regular', 'private'].includes(category) ||
      !Number.isFinite(studyHours) ||
      studyHours < 0.5 ||
      studyHours > 48 ||
      !Number.isFinite(completed) ||
      completed < 0 ||
      completed > 100
    ) {
      return NextResponse.json({ error: 'Invalid strategy request.' }, { status: 400 });
    }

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
        `
        id,
        conducting_institution_id,
        examination_category_id,
        academic_program_id,
        academic_scheme_id,
        semester_id,
        scheme_subject_id,
        offering_local_subject_id,
        assessment_type_id,
        scheme_subjects(subject_name, subject_code),
        offering_local_subjects(subject_name, subject_code),
        paper_intelligence(id, status, summary, syllabus_weightage, topic_frequency)
      `
      )
      .eq('id', paperId)
      .eq('is_published', true)
      .maybeSingle();

    if (paperError) throw paperError;
    if (!paper) {
      return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
    }

    const intelligence = Array.isArray(paper.paper_intelligence)
      ? paper.paper_intelligence[0]
      : paper.paper_intelligence;

    if (!intelligence || intelligence.status !== 'completed') {
      return NextResponse.json(
        {
          ready: false,
          status: intelligence?.status || 'pending',
          message: 'Pre-computed AI analysis is not ready for this paper yet.',
          strategy: null,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const { data: questions, error: questionError } = await supabase
      .from('paper_questions')
      .select('question_text, marks, unit_reference, topic_tags, question_type')
      .eq('paper_intelligence_id', intelligence.id)
      .order('display_order', { ascending: true })
      .limit(30);
    if (questionError) throw questionError;

    let groupQuery = supabase
      .from('paper_comparison_groups')
      .select('id')
      .eq('conducting_institution_id', paper.conducting_institution_id)
      .eq('examination_category_id', paper.examination_category_id)
      .eq('academic_program_id', paper.academic_program_id)
      .eq('academic_scheme_id', paper.academic_scheme_id)
      .eq('semester_id', paper.semester_id);
    groupQuery = applyNullableEq(groupQuery, 'scheme_subject_id', paper.scheme_subject_id);
    groupQuery = applyNullableEq(groupQuery, 'offering_local_subject_id', paper.offering_local_subject_id);
    groupQuery = applyNullableEq(groupQuery, 'assessment_type_id', paper.assessment_type_id);

    const { data: groupRow } = await groupQuery.maybeSingle();

    let analytics = null;
    let clusters = [];
    if (groupRow) {
      const [{ data: analyticsRow }, { data: clusterRows }] = await Promise.all([
        supabase
          .from('group_analytics')
          .select('schema_version, topic_frequency, marks_distribution, year_trends, pattern_changes')
          .eq('comparison_group_id', groupRow.id)
          .maybeSingle(),
        supabase
          .from('question_clusters')
          .select('id, representative_question_text')
          .eq('comparison_group_id', groupRow.id)
          .limit(20),
      ]);
      analytics = analyticsRow || null;
      clusters = clusterRows || [];
    }

    const subject = resolveSubjectMeta(paper);
    const strategy = buildReadOnlyStrategy({
      subject,
      intelligence,
      questions: questions || [],
      analytics,
      clusters,
      inputs: { exam, studyHours, completed, goal },
    });

    return NextResponse.json(
      { ready: true, strategy },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Pass strategy read failed:', error);
    return NextResponse.json({ error: 'Unable to load study strategy right now.' }, { status: 500 });
  }
}
