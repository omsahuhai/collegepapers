import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HISTORIAN_SCHEMA_VERSION,
  SIMILARITY_THRESHOLD,
  normalizeQuestionText,
  tokenizeQuestionWords,
  computeJaccardSimilarity,
  clusterGroupQuestions,
  computeGroupAnalytics,
  buildGroupCompletionPayload,
  fetchGroupComparableQuestions,
  runGroupAnalysis,
} from '../../lib/ai/historian.js';

test('normalizeQuestionText handles punctuation, whitespace, casing, NFKC, and nulls', () => {
  assert.equal(normalizeQuestionText(null), '');
  assert.equal(normalizeQuestionText('   '), '');
  assert.equal(
    normalizeQuestionText('Explain theﬁnition — ACID properties (in DBMS)!'),
    'explain thefinition acid properties in dbms'
  );
  assert.equal(
    normalizeQuestionText('Compare TCP and UDP protocols?'),
    'compare tcp and udp protocols'
  );
});

test('tokenizeQuestionWords strips glue stopwords and falls back when only stopwords exist', () => {
  const tokens = tokenizeQuestionWords('Explain the Waterfall model of SDLC!');
  assert.deepEqual([...tokens].sort(), ['explain', 'model', 'sdlc', 'waterfall']);

  const stopOnly = tokenizeQuestionWords('in the of');
  assert.deepEqual([...stopOnly].sort(), ['in', 'of', 'the']);

  assert.equal(tokenizeQuestionWords('').size, 0);
});

test('computeJaccardSimilarity matches exact sets and keeps distinct topics well below threshold', () => {
  const q1 = tokenizeQuestionWords('Explain Waterfall model of SDLC');
  const q2 = tokenizeQuestionWords('Explain the Waterfall model of SDLC in detail!');
  const q3 = tokenizeQuestionWords('Explain Dijkstra shortest path algorithm with example');

  assert.equal(computeJaccardSimilarity(q1, q1), 1);
  assert.ok(computeJaccardSimilarity(q1, q2) >= SIMILARITY_THRESHOLD);
  assert.ok(computeJaccardSimilarity(q1, q3) < 0.25);
  assert.equal(computeJaccardSimilarity(new Set(), new Set()), 0);
});

test('clusterGroupQuestions groups 3-year repeated variants and separates unrelated questions deterministically', () => {
  const questions = [
    {
      id: '33333333-0000-0000-0000-000000000003',
      paper_id: 'p-2026',
      paper_intelligence_id: 'pi-2026',
      examination_year: 2026,
      question_text: 'Explain Waterfall model of SDLC in detail.',
      marks: 8,
      topic_tags: ['SDLC', 'Waterfall'],
      display_order: 1,
    },
    {
      id: '11111111-0000-0000-0000-000000000001',
      paper_id: 'p-2024',
      paper_intelligence_id: 'pi-2024',
      examination_year: 2024,
      question_text: 'Explain Waterfall model of SDLC.',
      marks: 8,
      topic_tags: ['SDLC'],
      display_order: 1,
    },
    {
      id: '44444444-0000-0000-0000-000000000004',
      paper_id: 'p-2025',
      paper_intelligence_id: 'pi-2025',
      examination_year: 2025,
      question_text: 'Design an ER diagram for a University Library system.',
      marks: 10,
      topic_tags: ['ER Diagram'],
      display_order: 2,
    },
    {
      id: '22222222-0000-0000-0000-000000000002',
      paper_id: 'p-2025',
      paper_intelligence_id: 'pi-2025',
      examination_year: 2025,
      question_text: 'Explain the Waterfall model of SDLC!',
      marks: 8,
      topic_tags: ['sdlc', 'Waterfall'],
      display_order: 1,
    },
  ];

  const clustersForward = clusterGroupQuestions(questions);
  const clustersReversed = clusterGroupQuestions([...questions].reverse());

  assert.equal(clustersForward.length, 2);
  assert.deepEqual(clustersForward, clustersReversed);

  const repeatedCluster = clustersForward[0];
  assert.equal(repeatedCluster.occurrence_count, 3);
  assert.deepEqual(repeatedCluster.distinct_years, [2024, 2025, 2026]);
  assert.deepEqual(repeatedCluster.question_ids, [
    '11111111-0000-0000-0000-000000000001',
    '22222222-0000-0000-0000-000000000002',
    '33333333-0000-0000-0000-000000000003',
  ]);
  assert.equal(
    repeatedCluster.representative_question_text,
    'Explain Waterfall model of SDLC in detail.'
  );

  const unrelatedCluster = clustersForward[1];
  assert.equal(unrelatedCluster.occurrence_count, 1);
  assert.deepEqual(unrelatedCluster.question_ids, ['44444444-0000-0000-0000-000000000004']);
});

test('buildGroupCompletionPayload computes full analytics and handles 1-paper and 0-question edges', () => {
  const singlePaperQuestions = [
    {
      id: 'aaaaaaaa-0000-0000-0000-000000000001',
      paper_id: 'p1',
      paper_intelligence_id: 'pi1',
      examination_year: 2025,
      question_text: 'Define normalization.',
      marks: '5.00',
      section_label: 'Section A',
      unit_reference: 'Unit 2',
      topic_tags: ['Normalization', 'normalization'],
      question_type: 'short_answer',
      display_order: 1,
    },
    {
      id: 'aaaaaaaa-0000-0000-0000-000000000002',
      paper_id: 'p1',
      paper_intelligence_id: 'pi1',
      examination_year: 2025,
      question_text: 'Explain BCNF with proof.',
      marks: null,
      section_label: 'Section B',
      unit_reference: 'Unit 2',
      topic_tags: ['BCNF'],
      question_type: 'descriptive',
      display_order: 2,
    },
  ];

  const singleResult = buildGroupCompletionPayload(singlePaperQuestions);
  assert.equal(singleResult.analytics.schema_version, HISTORIAN_SCHEMA_VERSION);
  assert.equal(singleResult.analytics.topic_frequency.topics.Normalization.question_count, 1);
  assert.equal(singleResult.analytics.marks_distribution.questions_with_marks, 1);
  assert.equal(singleResult.analytics.marks_distribution.questions_without_marks, 1);
  assert.equal(singleResult.analytics.marks_distribution.by_marks_value['5'], 1);
  assert.equal(singleResult.analytics.pattern_changes.status, 'baseline_single_year');
  assert.equal(singleResult.cluster_assignments.length, 2);
  assert.equal('cluster_id' in singleResult.cluster_assignments[0], false);

  const emptyResult = buildGroupCompletionPayload([]);
  assert.deepEqual(emptyResult.cluster_assignments, []);
  assert.equal(emptyResult.analytics.pattern_changes.status, 'insufficient_history');
  assert.equal(emptyResult.stats.question_count, 0);
});

test('computeGroupAnalytics detects multi-year emerging topics, volume shifts, and section changes', () => {
  const multiYearQuestions = [
    {
      id: 'q-2024-1',
      paper_id: 'p-2024',
      paper_intelligence_id: 'pi-2024',
      examination_year: 2024,
      question_text: 'Explain Waterfall model.',
      marks: 10,
      section_label: 'Part A',
      topic_tags: ['Waterfall'],
      display_order: 1,
    },
    {
      id: 'q-2025-1',
      paper_id: 'p-2025',
      paper_intelligence_id: 'pi-2025',
      examination_year: 2025,
      question_text: 'Explain Waterfall model.',
      marks: 4,
      section_label: 'Section A',
      topic_tags: ['Waterfall'],
      display_order: 1,
    },
    {
      id: 'q-2025-2',
      paper_id: 'p-2025',
      paper_intelligence_id: 'pi-2025',
      examination_year: 2025,
      question_text: 'Describe Agile DevOps CI/CD pipeline.',
      marks: 5,
      section_label: 'Section B',
      topic_tags: ['DevOps'],
      display_order: 2,
    },
    {
      id: 'q-2025-3',
      paper_id: 'p-2025',
      paper_intelligence_id: 'pi-2025',
      examination_year: 2025,
      question_text: 'Write short notes on Test-Driven Development.',
      marks: 6,
      section_label: 'Section B',
      topic_tags: ['Testing'],
      display_order: 3,
    },
  ];

  const clusters = clusterGroupQuestions(multiYearQuestions);
  const analytics = computeGroupAnalytics(multiYearQuestions, clusters);

  assert.equal(analytics.pattern_changes.status, 'changes_detected');
  assert.deepEqual(analytics.pattern_changes.emerging_topics, ['DevOps', 'Testing']);
  assert.equal(analytics.pattern_changes.recurring_cluster_count, 1);

  const changeTypes = new Set(analytics.pattern_changes.changes.map((c) => c.type));
  assert.ok(changeTypes.has('question_volume_shift'));
  assert.ok(changeTypes.has('marks_weight_shift'));
  assert.ok(changeTypes.has('emerging_topics'));
  assert.ok(changeTypes.has('section_structure_change'));
});

test('fetchGroupComparableQuestions enforces strict comparison_group_id isolation and null-safe filters', async () => {
  const recordedCalls = [];

  function makeMockClient({ paperRows, questionRows }) {
    return {
      from(table) {
        const filters = [];
        const queryObj = {
          select(cols) {
            recordedCalls.push({ table, op: 'select', cols });
            return queryObj;
          },
          eq(col, val) {
            filters.push({ op: 'eq', col, val });
            return queryObj;
          },
          is(col, val) {
            filters.push({ op: 'is', col, val });
            return queryObj;
          },
          in(col, vals) {
            filters.push({ op: 'in', col, vals });
            return queryObj;
          },
          order() {
            return queryObj;
          },
          async maybeSingle() {
            recordedCalls.push({ table, filters: [...filters] });
            return {
              data: {
                id: 'grp-1',
                conducting_institution_id: 'inst-1',
                examination_category_id: 'cat-1',
                academic_program_id: 'prog-1',
                academic_scheme_id: 'sch-1',
                semester_id: 'sem-1',
                scheme_subject_id: null,
                offering_local_subject_id: 'local-1',
                assessment_type_id: 'cia-1',
              },
              error: null,
            };
          },
          then(resolve) {
            recordedCalls.push({ table, filters: [...filters] });
            if (table === 'papers') {
              resolve({ data: paperRows, error: null });
            } else if (table === 'comparable_paper_questions') {
              resolve({ data: questionRows, error: null });
            } else {
              resolve({ data: [], error: null });
            }
          },
        };
        return queryObj;
      },
    };
  }

  const clientWithData = makeMockClient({
    paperRows: [
      { id: 'paper-2025', examination_year: 2025, paper_intelligence: { id: 'pi-2', status: 'completed' } },
      { id: 'paper-pending', examination_year: 2026, paper_intelligence: { id: 'pi-3', status: 'pending' } },
    ],
    questionRows: [
      {
        id: 'q-1',
        paper_intelligence_id: 'pi-2',
        question_number: '1',
        question_text: 'Explain Scrum ceremonies.',
        normalized_text: null,
        marks: 8,
        section_label: 'A',
        unit_reference: 'Unit 1',
        topic_tags: ['Scrum'],
        display_order: 1,
        question_type: 'descriptive',
      },
    ],
  });

  const rows = await fetchGroupComparableQuestions({
    comparisonGroupId: 'grp-1',
    supabaseClient: clientWithData,
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].examination_year, 2025);
  assert.equal(rows[0].paper_id, 'paper-2025');

  const papersQueryFilters = recordedCalls.find((c) => c.table === 'papers' && c.filters)?.filters;
  assert.ok(papersQueryFilters.some((f) => f.op === 'is' && f.col === 'scheme_subject_id' && f.val === null));
  assert.ok(
    papersQueryFilters.some((f) => f.op === 'eq' && f.col === 'offering_local_subject_id' && f.val === 'local-1')
  );
  assert.ok(
    papersQueryFilters.some((f) => f.op === 'eq' && f.col === 'assessment_type_id' && f.val === 'cia-1')
  );
  assert.ok(papersQueryFilters.some((f) => f.op === 'eq' && f.col === 'is_published' && f.val === true));

  const cpqFilters = recordedCalls.find((c) => c.table === 'comparable_paper_questions' && c.filters)?.filters;
  assert.deepEqual(cpqFilters[0].vals, ['pi-2']);
});

test('runGroupAnalysis rejects missing comparisonGroupId and transforms fetched questions cleanly', async () => {
  await assert.rejects(() => runGroupAnalysis({}), /comparisonGroupId is required/);

  const res = await runGroupAnalysis({
    comparisonGroupId: 'grp-xyz',
    fetchQuestions: async () => [
      {
        id: 'q-1',
        paper_id: 'p-1',
        paper_intelligence_id: 'pi-1',
        examination_year: 2024,
        question_text: 'Explain ACID properties.',
        marks: 5,
        topic_tags: ['ACID'],
      },
    ],
  });

  assert.equal(res.comparison_group_id, 'grp-xyz');
  assert.equal(res.p_cluster_assignments.length, 1);
  assert.equal(res.p_analytics.schema_version, 1);
});
