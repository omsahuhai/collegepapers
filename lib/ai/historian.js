/**
 * Deterministic, zero-AI Historian engine for grouping comparable exam questions
 * within a single comparison_group_id and computing longitudinal analytics.
 */

export const HISTORIAN_SCHEMA_VERSION = 1;
export const SIMILARITY_THRESHOLD = 0.65;

const ZERO_AI_STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'with',
  'by',
  'from',
  'as',
  'that',
  'this',
  'these',
  'those',
  'it',
  'its',
  'into',
  'about',
  'their',
  'our',
  'your',
  'which',
  'who',
  'whom',
]);

/**
 * Normalize question text deterministically on the fly without persisting back to DB.
 * Uses Unicode NFKC, lowercasing, and punctuation removal.
 */
export function normalizeQuestionText(text) {
  if (typeof text !== 'string') {
    return '';
  }

  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Tokenize question text (raw or normalized) into a deduplicated Set of comparison tokens.
 * Removes lightweight English function stop-words, falling back to all tokens if filtering empties the set.
 */
export function tokenizeQuestionWords(textOrNormalized) {
  const normalized = normalizeQuestionText(textOrNormalized);
  if (!normalized) {
    return new Set();
  }

  const allTokens = normalized.split(/\s+/).filter(Boolean);
  const filtered = allTokens.filter((token) => !ZERO_AI_STOP_WORDS.has(token));
  return new Set(filtered.length > 0 ? filtered : allTokens);
}

/**
 * Compute Jaccard similarity |A ∩ B| / |A ∪ B| between two token collections.
 */
export function computeJaccardSimilarity(tokensA, tokensB) {
  const setA = tokensA instanceof Set ? tokensA : new Set(tokensA || []);
  const setB = tokensB instanceof Set ? tokensB : new Set(tokensB || []);

  if (setA.size === 0 && setB.size === 0) {
    return 0;
  }

  let intersection = 0;
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  for (const token of smaller) {
    if (larger.has(token)) {
      intersection += 1;
    }
  }

  const unionSize = setA.size + setB.size - intersection;
  return unionSize === 0 ? 0 : intersection / unionSize;
}

function compareStrings(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function sortQuestionsDeterministically(questions) {
  return [...questions].sort((a, b) => {
    const yearA = Number.isFinite(Number(a?.examination_year)) ? Number(a.examination_year) : 0;
    const yearB = Number.isFinite(Number(b?.examination_year)) ? Number(b.examination_year) : 0;
    if (yearA !== yearB) return yearA - yearB;

    const intelDiff = compareStrings(
      String(a?.paper_intelligence_id || a?.paper_id || ''),
      String(b?.paper_intelligence_id || b?.paper_id || '')
    );
    if (intelDiff !== 0) return intelDiff;

    const orderA = Number.isFinite(Number(a?.display_order)) ? Number(a.display_order) : 0;
    const orderB = Number.isFinite(Number(b?.display_order)) ? Number(b.display_order) : 0;
    if (orderA !== orderB) return orderA - orderB;

    return compareStrings(String(a?.id || ''), String(b?.id || ''));
  });
}

function pickBestRepresentativeText(items) {
  let best = '';
  for (const item of items) {
    const candidate = String(item?.question_text || item?.normalized_text || '').trim();
    if (!candidate) continue;
    if (!best) {
      best = candidate;
      continue;
    }
    if (candidate.length > best.length || (candidate.length === best.length && compareStrings(candidate, best) < 0)) {
      best = candidate;
    }
  }
  return best || '[Untitled question]';
}

function getDistinctYears(items) {
  const years = new Set();
  for (const item of items) {
    const year = Number(item?.examination_year);
    if (Number.isInteger(year) && year >= 1900 && year <= 2200) {
      years.add(year);
    }
  }
  return [...years].sort((a, b) => a - b);
}

/**
 * Group comparable questions deterministically into exact-then-Jaccard clusters.
 * Every input question with a valid `id` is assigned to exactly one cluster.
 */
export function clusterGroupQuestions(questions, options = {}) {
  const threshold =
    typeof options.threshold === 'number' && Number.isFinite(options.threshold)
      ? options.threshold
      : SIMILARITY_THRESHOLD;

  const validQuestions = sortQuestionsDeterministically(
    (Array.isArray(questions) ? questions : []).filter((q) => q && typeof q.id === 'string' && q.id.trim())
  );

  if (validQuestions.length === 0) {
    return [];
  }

  // Exact normalized_text pre-grouping (computed on the fly, never written back to DB)
  const exactBuckets = [];
  const exactIndexByKey = new Map();

  for (const question of validQuestions) {
    const rawText = String(question.question_text || question.normalized_text || '').trim();
    const norm = normalizeQuestionText(rawText);
    const bucketKey = norm ? `norm:${norm}` : `empty:${question.id}`;

    let bucket = exactIndexByKey.get(bucketKey);
    if (!bucket) {
      bucket = {
        norm,
        tokens: tokenizeQuestionWords(norm),
        items: [],
      };
      exactIndexByKey.set(bucketKey, bucket);
      exactBuckets.push(bucket);
    }
    bucket.items.push(question);
  }

  // Deterministic greedy assignment against fixed cluster medoid/representative token sets
  const clusters = [];
  for (const bucket of exactBuckets) {
    let bestCluster = null;
    let bestScore = -1;

    if (bucket.tokens.size > 0) {
      for (const cluster of clusters) {
        if (cluster.repTokens.size === 0) continue;
        const score = computeJaccardSimilarity(bucket.tokens, cluster.repTokens);
        if (score >= threshold && score > bestScore) {
          bestScore = score;
          bestCluster = cluster;
        }
      }
    }

    if (bestCluster) {
      bestCluster.items.push(...bucket.items);
    } else {
      clusters.push({
        repTokens: bucket.tokens,
        items: [...bucket.items],
      });
    }
  }

  const finalized = clusters.map((cluster) => {
    const orderedItems = sortQuestionsDeterministically(cluster.items);
    const questionIds = orderedItems.map((item) => item.id);
    const distinctYears = getDistinctYears(orderedItems);
    return {
      representative_question_text: pickBestRepresentativeText(orderedItems),
      question_ids: questionIds,
      distinct_years: distinctYears,
      occurrence_count: questionIds.length,
    };
  });

  // Sort clusters most-repeated / widest-year-span first for clean deterministic keys
  finalized.sort((a, b) => {
    if (b.distinct_years.length !== a.distinct_years.length) {
      return b.distinct_years.length - a.distinct_years.length;
    }
    if (b.occurrence_count !== a.occurrence_count) {
      return b.occurrence_count - a.occurrence_count;
    }
    const textDiff = compareStrings(a.representative_question_text, b.representative_question_text);
    if (textDiff !== 0) return textDiff;
    return compareStrings(a.question_ids[0] || '', b.question_ids[0] || '');
  });

  return finalized.map((cluster, index) => ({
    cluster_local_key: `cluster_${index + 1}`,
    ...cluster,
  }));
}

function roundTo2(value) {
  return Math.round(value * 100) / 100;
}

function parseNumericMarks(rawMarks) {
  if (rawMarks === null || rawMarks === undefined || rawMarks === '') {
    return null;
  }
  const num = Number(rawMarks);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function getPaperKey(q) {
  return String(q.paper_id || q.paper_intelligence_id || q.id);
}

function collectQuestionTopicEntries(questions) {
  const canonicalLabels = new Map();
  const topicStats = new Map();
  const unitStats = new Map();

  for (const q of questions) {
    const marks = parseNumericMarks(q.marks);
    const paperKey = getPaperKey(q);
    const year = Number.isInteger(Number(q.examination_year)) ? Number(q.examination_year) : null;

    const unitLabel = typeof q.unit_reference === 'string' ? q.unit_reference.trim() : '';
    if (unitLabel) {
      const unitNorm = unitLabel.toLowerCase();
      if (!unitStats.has(unitNorm)) {
        unitStats.set(unitNorm, {
          label: unitLabel,
          question_count: 0,
          paper_keys: new Set(),
          total_marks: 0,
        });
      }
      const entry = unitStats.get(unitNorm);
      entry.question_count += 1;
      entry.paper_keys.add(paperKey);
      if (marks !== null) entry.total_marks += marks;
    }

    const seenOnQuestion = new Set();
    const rawTags = Array.isArray(q.topic_tags) ? q.topic_tags : [];
    for (const rawTag of rawTags) {
      if (typeof rawTag !== 'string') continue;
      const trimmed = rawTag.trim();
      if (!trimmed) continue;
      const norm = trimmed.toLowerCase();
      if (seenOnQuestion.has(norm)) continue;
      seenOnQuestion.add(norm);

      if (!canonicalLabels.has(norm)) {
        canonicalLabels.set(norm, trimmed);
      }
      const label = canonicalLabels.get(norm);
      if (!topicStats.has(norm)) {
        topicStats.set(norm, {
          label,
          question_count: 0,
          paper_keys: new Set(),
          years: new Set(),
          total_marks: 0,
        });
      }
      const entry = topicStats.get(norm);
      entry.question_count += 1;
      entry.paper_keys.add(paperKey);
      if (year !== null) entry.years.add(year);
      if (marks !== null) entry.total_marks += marks;
    }
  }

  return { topicStats, unitStats };
}

function computeTopicFrequencySection(questions, totalPapers) {
  const totalQuestions = questions.length;
  const { topicStats, unitStats } = collectQuestionTopicEntries(questions);

  const sortedTopics = [...topicStats.values()].sort((a, b) => {
    if (b.question_count !== a.question_count) return b.question_count - a.question_count;
    if (b.paper_keys.size !== a.paper_keys.size) return b.paper_keys.size - a.paper_keys.size;
    return compareStrings(a.label, b.label);
  });

  const topics = {};
  for (const t of sortedTopics) {
    topics[t.label] = {
      question_count: t.question_count,
      paper_count: t.paper_keys.size,
      total_marks: roundTo2(t.total_marks),
      years: [...t.years].sort((a, b) => a - b),
      share_pct: totalQuestions > 0 ? roundTo2((t.question_count / totalQuestions) * 100) : 0,
    };
  }

  const sortedUnits = [...unitStats.values()].sort((a, b) => {
    if (b.question_count !== a.question_count) return b.question_count - a.question_count;
    return compareStrings(a.label, b.label);
  });

  const units = {};
  for (const u of sortedUnits) {
    units[u.label] = {
      question_count: u.question_count,
      paper_count: u.paper_keys.size,
      total_marks: roundTo2(u.total_marks),
      share_pct: totalQuestions > 0 ? roundTo2((u.question_count / totalQuestions) * 100) : 0,
    };
  }

  return {
    total_questions: totalQuestions,
    total_papers: totalPapers,
    topics,
    top_topics: sortedTopics.slice(0, 10).map((t) => t.label),
    units,
  };
}

function computeMarksDistributionSection(questions) {
  let questionsWithMarks = 0;
  let questionsWithoutMarks = 0;
  let totalMarks = 0;
  let minMarks = null;
  let maxMarks = null;
  const byMarksCounts = new Map();
  const byTypeMap = new Map();
  const bySectionMap = new Map();

  for (const q of questions) {
    const marks = parseNumericMarks(q.marks);
    if (marks !== null) {
      questionsWithMarks += 1;
      totalMarks += marks;
      minMarks = minMarks === null ? marks : Math.min(minMarks, marks);
      maxMarks = maxMarks === null ? marks : Math.max(maxMarks, marks);
      byMarksCounts.set(marks, (byMarksCounts.get(marks) || 0) + 1);
    } else {
      questionsWithoutMarks += 1;
    }

    const qType = typeof q.question_type === 'string' && q.question_type.trim() ? q.question_type.trim() : 'unspecified';
    if (!byTypeMap.has(qType)) {
      byTypeMap.set(qType, { question_count: 0, total_marks: 0 });
    }
    const typeEntry = byTypeMap.get(qType);
    typeEntry.question_count += 1;
    if (marks !== null) typeEntry.total_marks += marks;

    const section =
      typeof q.section_label === 'string' && q.section_label.trim() ? q.section_label.trim() : 'Unspecified';
    if (!bySectionMap.has(section)) {
      bySectionMap.set(section, { question_count: 0, total_marks: 0 });
    }
    const secEntry = bySectionMap.get(section);
    secEntry.question_count += 1;
    if (marks !== null) secEntry.total_marks += marks;
  }

  const byMarksValue = {};
  for (const markVal of [...byMarksCounts.keys()].sort((a, b) => a - b)) {
    byMarksValue[String(markVal)] = byMarksCounts.get(markVal);
  }

  const byQuestionType = {};
  for (const key of [...byTypeMap.keys()].sort(compareStrings)) {
    const entry = byTypeMap.get(key);
    byQuestionType[key] = {
      question_count: entry.question_count,
      total_marks: roundTo2(entry.total_marks),
    };
  }

  const bySection = {};
  for (const key of [...bySectionMap.keys()].sort(compareStrings)) {
    const entry = bySectionMap.get(key);
    bySection[key] = {
      question_count: entry.question_count,
      total_marks: roundTo2(entry.total_marks),
    };
  }

  return {
    questions_with_marks: questionsWithMarks,
    questions_without_marks: questionsWithoutMarks,
    total_marks_observed: roundTo2(totalMarks),
    avg_marks_per_question: questionsWithMarks > 0 ? roundTo2(totalMarks / questionsWithMarks) : null,
    min_marks: minMarks,
    max_marks: maxMarks,
    by_marks_value: byMarksValue,
    by_question_type: byQuestionType,
    by_section: bySection,
  };
}

function buildQuestionToClusterMap(clusters) {
  const repeatedClusterByQuestionId = new Map();
  for (const cluster of clusters) {
    const isRepeated = cluster.occurrence_count >= 2;
    if (!isRepeated) continue;
    for (const qId of cluster.question_ids) {
      repeatedClusterByQuestionId.set(qId, cluster.cluster_local_key);
    }
  }
  return repeatedClusterByQuestionId;
}

function computeYearTrendsSection(questions, clusters) {
  const repeatedByQid = buildQuestionToClusterMap(clusters);
  const yearBuckets = new Map();

  for (const q of questions) {
    const year = Number(q.examination_year);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) continue;

    if (!yearBuckets.has(year)) {
      yearBuckets.set(year, {
        paper_keys: new Set(),
        questions: [],
        total_marks: 0,
        repeated_question_count: 0,
        sections: new Set(),
        marks_values: [],
      });
    }
    const bucket = yearBuckets.get(year);
    bucket.paper_keys.add(getPaperKey(q));
    bucket.questions.push(q);
    const marks = parseNumericMarks(q.marks);
    if (marks !== null) {
      bucket.total_marks += marks;
      bucket.marks_values.push(marks);
    }
    if (repeatedByQid.has(q.id)) {
      bucket.repeated_question_count += 1;
    }
    if (typeof q.section_label === 'string' && q.section_label.trim()) {
      bucket.sections.add(q.section_label.trim());
    }
  }

  const yearsCovered = [...yearBuckets.keys()].sort((a, b) => a - b);
  const byYear = {};

  for (const year of yearsCovered) {
    const bucket = yearBuckets.get(year);
    const { topicStats } = collectQuestionTopicEntries(bucket.questions);
    const sortedYearTopics = [...topicStats.values()].sort((a, b) => {
      if (b.question_count !== a.question_count) return b.question_count - a.question_count;
      return compareStrings(a.label, b.label);
    });

    const topicCounts = {};
    for (const t of sortedYearTopics) {
      topicCounts[t.label] = t.question_count;
    }

    byYear[String(year)] = {
      paper_count: bucket.paper_keys.size,
      question_count: bucket.questions.length,
      total_marks: roundTo2(bucket.total_marks),
      avg_marks_per_question:
        bucket.marks_values.length > 0
          ? roundTo2(bucket.total_marks / bucket.marks_values.length)
          : null,
      repeated_cluster_questions: bucket.repeated_question_count,
      sections: [...bucket.sections].sort(compareStrings),
      top_topics: sortedYearTopics.slice(0, 5).map((t) => t.label),
      topic_counts: topicCounts,
    };
  }

  const repeatedClusters = clusters.filter((c) => c.occurrence_count >= 2);
  const crossYearClusters = clusters.filter((c) => c.distinct_years.length >= 2);

  return {
    years_covered: yearsCovered,
    total_years: yearsCovered.length,
    by_year: byYear,
    repeated_questions: {
      total_clusters: clusters.length,
      repeated_cluster_count: repeatedClusters.length,
      cross_year_repeat_count: crossYearClusters.length,
      top_repeated_clusters: repeatedClusters.slice(0, 15).map((c) => ({
        cluster_local_key: c.cluster_local_key,
        representative_question_text: c.representative_question_text,
        occurrence_count: c.occurrence_count,
        distinct_year_count: c.distinct_years.length,
        years: c.distinct_years,
        question_ids: c.question_ids,
      })),
    },
  };
}

function computePatternChangesSection(yearTrends, clusters) {
  const yearsCovered = yearTrends.years_covered;
  const crossYearRepeatCount = yearTrends.repeated_questions.cross_year_repeat_count;

  if (yearsCovered.length === 0) {
    return {
      status: 'insufficient_history',
      years_compared: [],
      changes: [],
      recurring_cluster_count: 0,
      summary: 'No comparable questions found in this comparison group yet.',
    };
  }

  if (yearsCovered.length === 1) {
    return {
      status: 'baseline_single_year',
      years_compared: yearsCovered,
      baseline_year: yearsCovered[0],
      latest_year: yearsCovered[0],
      changes: [],
      recurring_cluster_count: crossYearRepeatCount,
      summary: `Baseline analytics computed from ${yearsCovered[0]} (${yearTrends.by_year[String(yearsCovered[0])].question_count} questions); multi-year pattern changes require at least 2 distinct examination years.`,
    };
  }

  const firstYear = yearsCovered[0];
  const prevYear = yearsCovered[yearsCovered.length - 2];
  const latestYear = yearsCovered[yearsCovered.length - 1];
  const prevData = yearTrends.by_year[String(prevYear)];
  const latestData = yearTrends.by_year[String(latestYear)];

  const changes = [];

  // 1. Questions-per-paper volume shift between previous and latest year
  const prevQPerPaper = prevData.paper_count > 0 ? prevData.question_count / prevData.paper_count : 0;
  const latestQPerPaper = latestData.paper_count > 0 ? latestData.question_count / latestData.paper_count : 0;
  if (Math.abs(latestQPerPaper - prevQPerPaper) >= 2) {
    changes.push({
      type: 'question_volume_shift',
      from_year: prevYear,
      to_year: latestYear,
      prev_questions_per_paper: roundTo2(prevQPerPaper),
      latest_questions_per_paper: roundTo2(latestQPerPaper),
      description: `Questions per paper changed from ${roundTo2(prevQPerPaper)} (${prevYear}) to ${roundTo2(latestQPerPaper)} (${latestYear}).`,
    });
  }

  // 2. Average marks per question shift (>= 1.5 marks shift)
  if (
    typeof prevData.avg_marks_per_question === 'number' &&
    typeof latestData.avg_marks_per_question === 'number' &&
    Math.abs(latestData.avg_marks_per_question - prevData.avg_marks_per_question) >= 1.5
  ) {
    changes.push({
      type: 'marks_weight_shift',
      from_year: prevYear,
      to_year: latestYear,
      prev_avg_marks: prevData.avg_marks_per_question,
      latest_avg_marks: latestData.avg_marks_per_question,
      description: `Average marks per question shifted from ${prevData.avg_marks_per_question} (${prevYear}) to ${latestData.avg_marks_per_question} (${latestYear}).`,
    });
  }

  // 3. Emerging vs declining topics relative to all prior years
  const priorTopics = new Set();
  for (const year of yearsCovered.slice(0, -1)) {
    const tCounts = yearTrends.by_year[String(year)]?.topic_counts || {};
    for (const topic of Object.keys(tCounts)) {
      priorTopics.add(topic);
    }
  }
  const latestTopics = new Set(Object.keys(latestData.topic_counts || {}));

  const emergingTopics = [...latestTopics].filter((t) => !priorTopics.has(t)).sort(compareStrings);
  const decliningTopics = [...priorTopics].filter((t) => !latestTopics.has(t)).sort(compareStrings);

  if (emergingTopics.length > 0 && priorTopics.size > 0) {
    changes.push({
      type: 'emerging_topics',
      year: latestYear,
      topics: emergingTopics,
      description: `New topics appeared in ${latestYear}: ${emergingTopics.join(', ')}.`,
    });
  }

  if (decliningTopics.length > 0 && latestTopics.size > 0) {
    changes.push({
      type: 'omitted_prior_topics',
      year: latestYear,
      topics: decliningTopics,
      description: `Previously tested topics absent in ${latestYear}: ${decliningTopics.join(', ')}.`,
    });
  }

  // 4. Section layout change between previous and latest year
  const prevSections = prevData.sections || [];
  const latestSections = latestData.sections || [];
  if (
    prevSections.length > 0 &&
    latestSections.length > 0 &&
    JSON.stringify(prevSections) !== JSON.stringify(latestSections)
  ) {
    changes.push({
      type: 'section_structure_change',
      from_year: prevYear,
      to_year: latestYear,
      prev_sections: prevSections,
      latest_sections: latestSections,
      description: `Section structure changed from [${prevSections.join(', ')}] in ${prevYear} to [${latestSections.join(', ')}] in ${latestYear}.`,
    });
  }

  const repeatedCoreTotal = clusters.filter((c) => c.distinct_years.length >= 2).length;

  return {
    status: changes.length > 0 ? 'changes_detected' : 'stable',
    years_compared: yearsCovered,
    baseline_year: firstYear,
    previous_year: prevYear,
    latest_year: latestYear,
    emerging_topics: emergingTopics,
    declining_topics: decliningTopics,
    recurring_cluster_count: repeatedCoreTotal,
    changes,
    summary:
      changes.length > 0
        ? `Detected ${changes.length} pattern shift(s) across ${yearsCovered.length} examination years (${firstYear}-${latestYear}).`
        : `Consistent exam pattern observed across ${yearsCovered.length} examination years (${firstYear}-${latestYear}).`,
  };
}

/**
 * Compute deterministic topic, marks, year-trend, and pattern-change analytics
 * strictly from one comparison group's comparable questions and clusters.
 */
export function computeGroupAnalytics(questions, clusters) {
  const validQuestions = Array.isArray(questions) ? questions : [];
  const validClusters = Array.isArray(clusters) ? clusters : [];
  const distinctPaperKeys = new Set(validQuestions.map(getPaperKey));

  const topic_frequency = computeTopicFrequencySection(validQuestions, distinctPaperKeys.size);
  const marks_distribution = computeMarksDistributionSection(validQuestions);
  const year_trends = computeYearTrendsSection(validQuestions, validClusters);
  const pattern_changes = computePatternChangesSection(year_trends, validClusters);

  return {
    schema_version: HISTORIAN_SCHEMA_VERSION,
    topic_frequency,
    marks_distribution,
    year_trends,
    pattern_changes,
  };
}

/**
 * Pure in-memory transformation producing the exact payloads expected by
 * public.complete_group_analysis_job(p_cluster_assignments, p_analytics).
 */
export function buildGroupCompletionPayload(questions, options = {}) {
  const clusters = clusterGroupQuestions(questions, options);
  const analytics = computeGroupAnalytics(questions, clusters);

  // Omit cluster_id so complete_group_analysis_job cleanly replaces prior clusters on recomputes.
  const cluster_assignments = clusters.map((cluster) => ({
    cluster_local_key: cluster.cluster_local_key,
    representative_question_text: cluster.representative_question_text,
    question_ids: cluster.question_ids,
  }));

  return {
    cluster_assignments,
    analytics,
    stats: {
      question_count: Array.isArray(questions) ? questions.length : 0,
      cluster_count: clusters.length,
      repeated_cluster_count: clusters.filter((c) => c.occurrence_count >= 2).length,
      cross_year_cluster_count: clusters.filter((c) => c.distinct_years.length >= 2).length,
      distinct_year_count: analytics.year_trends.total_years,
    },
  };
}

function applyNullableFilter(query, column, value) {
  return value === null || value === undefined ? query.is(column, null) : query.eq(column, value);
}

/**
 * Fetch comparable leaf questions strictly belonging to a single comparison_group_id.
 * Reads the canonical group definition from paper_comparison_groups, joins to published/completed
 * papers ONLY to enforce the group's exact identity and read examination_year, then queries
 * public.comparable_paper_questions strictly for those paper_intelligence IDs.
 */
export async function fetchGroupComparableQuestions({ comparisonGroupId, supabaseClient } = {}) {
  if (!comparisonGroupId) {
    throw new Error('comparisonGroupId is required for fetchGroupComparableQuestions');
  }

  const client = supabaseClient || (await import('../supabase.js')).supabase;

  const { data: groupRow, error: groupError } = await client
    .from('paper_comparison_groups')
    .select(
      'id, conducting_institution_id, examination_category_id, academic_program_id, academic_scheme_id, semester_id, scheme_subject_id, offering_local_subject_id, assessment_type_id'
    )
    .eq('id', comparisonGroupId)
    .maybeSingle();

  if (groupError) {
    throw new Error(`Failed to load comparison group ${comparisonGroupId}: ${groupError.message}`);
  }
  if (!groupRow) {
    throw new Error(`Comparison group ${comparisonGroupId} not found`);
  }

  let papersQuery = client
    .from('papers')
    .select('id, examination_year, paper_intelligence!inner(id, status)')
    .eq('conducting_institution_id', groupRow.conducting_institution_id)
    .eq('examination_category_id', groupRow.examination_category_id)
    .eq('academic_program_id', groupRow.academic_program_id)
    .eq('academic_scheme_id', groupRow.academic_scheme_id)
    .eq('semester_id', groupRow.semester_id)
    .eq('is_published', true);

  papersQuery = applyNullableFilter(papersQuery, 'scheme_subject_id', groupRow.scheme_subject_id);
  papersQuery = applyNullableFilter(papersQuery, 'offering_local_subject_id', groupRow.offering_local_subject_id);
  papersQuery = applyNullableFilter(papersQuery, 'assessment_type_id', groupRow.assessment_type_id);

  const { data: paperRows, error: papersError } = await papersQuery;
  if (papersError) {
    throw new Error(`Failed to load papers for comparison group ${comparisonGroupId}: ${papersError.message}`);
  }

  const paperInfoByIntelId = new Map();
  for (const paper of paperRows || []) {
    const intelRecords = Array.isArray(paper.paper_intelligence)
      ? paper.paper_intelligence
      : paper.paper_intelligence
        ? [paper.paper_intelligence]
        : [];
    for (const intel of intelRecords) {
      if (intel?.id && intel.status === 'completed') {
        paperInfoByIntelId.set(intel.id, {
          paper_id: paper.id,
          examination_year: paper.examination_year,
        });
      }
    }
  }

  const intelIds = [...paperInfoByIntelId.keys()].sort(compareStrings);
  if (intelIds.length === 0) {
    return [];
  }

  const comparableQuestions = [];
  const CHUNK_SIZE = 100;
  for (let i = 0; i < intelIds.length; i += CHUNK_SIZE) {
    const chunk = intelIds.slice(i, i + CHUNK_SIZE);
    const { data: qRows, error: qError } = await client
      .from('comparable_paper_questions')
      .select(
        'id, paper_intelligence_id, question_number, question_text, normalized_text, marks, section_label, unit_reference, topic_tags, display_order, question_type'
      )
      .in('paper_intelligence_id', chunk)
      .order('paper_intelligence_id', { ascending: true })
      .order('display_order', { ascending: true })
      .order('id', { ascending: true });

    if (qError) {
      throw new Error(`Failed to fetch comparable questions for group ${comparisonGroupId}: ${qError.message}`);
    }

    for (const row of qRows || []) {
      const paperInfo = paperInfoByIntelId.get(row.paper_intelligence_id);
      if (!paperInfo) continue;
      comparableQuestions.push({
        ...row,
        paper_id: paperInfo.paper_id,
        examination_year: paperInfo.examination_year,
      });
    }
  }

  return sortQuestionsDeterministically(comparableQuestions);
}

/**
 * Execute deterministic zero-AI group analysis for one comparison_group_id.
 * Returns exact p_cluster_assignments and p_analytics payloads ready for complete_group_analysis_job.
 */
export async function runGroupAnalysis({
  comparisonGroupId,
  supabaseClient,
  fetchQuestions,
  similarityThreshold,
} = {}) {
  if (!comparisonGroupId) {
    throw new Error('comparisonGroupId is required for runGroupAnalysis');
  }

  const loader = typeof fetchQuestions === 'function' ? fetchQuestions : fetchGroupComparableQuestions;
  const comparableQuestions = await loader({ comparisonGroupId, supabaseClient });

  const { cluster_assignments, analytics, stats } = buildGroupCompletionPayload(comparableQuestions, {
    threshold: similarityThreshold,
  });

  return {
    comparison_group_id: comparisonGroupId,
    p_cluster_assignments: cluster_assignments,
    p_analytics: analytics,
    stats,
  };
}
