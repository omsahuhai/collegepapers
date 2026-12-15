#!/usr/bin/env node
/**
 * PRO-10 Before/After Synthetic Discovery Benchmark
 *
 * Compares PRO-9's nested sequential leaf-by-leaf traversal against PRO-10's
 * bulk paginated `discoverEligibleCatalogue()` + batched `evaluateInstitutionVisibility()`.
 *
 * Run with:
 *   node tests/benchmarks/seo-sitemap-benchmark.mjs
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const SIMULATED_QUERY_LATENCY_MS = Number(process.env.BENCH_QUERY_LATENCY_MS || 2);
const POSTGREST_DEFAULT_LIMIT = 1000;

const benchState = {
  queryCount: 0,
  fromHandler: null,
  rpcHandler: null,
  flagsHandler: null,
};

globalThis.__pro10Bench = {
  get state() {
    return benchState;
  },
};

const stubs = {
  'supabase-public': `
    export const supabasePublic = {
      from(table) { return globalThis.__pro10Bench.state.fromHandler('public', table); },
    };
  `,
  'supabase': `
    export const supabase = {
      from(table) { return globalThis.__pro10Bench.state.fromHandler('server', table); },
      rpc(name, payload) { return globalThis.__pro10Bench.state.rpcHandler(name, payload); },
    };
  `,
  'flags': `
    export async function readFeatureFlags(keys, opts) {
      return globalThis.__pro10Bench.state.flagsHandler(keys, opts);
    }
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { url: 'data:text/javascript,export default {};', shortCircuit: true };
    }
    if (
      specifier === '../supabase-public.js' ||
      specifier === './supabase-public.js' ||
      specifier.endsWith('/lib/supabase-public.js')
    ) {
      return { url: 'data:text/javascript,' + encodeURIComponent(stubs['supabase-public']), shortCircuit: true };
    }
    if (
      specifier === '../supabase.js' ||
      specifier === './supabase.js' ||
      specifier.endsWith('/lib/supabase.js')
    ) {
      return { url: 'data:text/javascript,' + encodeURIComponent(stubs['supabase']), shortCircuit: true };
    }
    if (
      specifier === '../feature-flags.js' ||
      specifier === './feature-flags.js' ||
      specifier.endsWith('/lib/feature-flags.js')
    ) {
      return { url: 'data:text/javascript,' + encodeURIComponent(stubs['flags']), shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL('../../' + specifier.slice(2), import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { discoverEligibleCatalogue } = await import('../../lib/seo/discovery.js');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildSyntheticDataset() {
  // 25 institutions: 5 universities + 20 affiliated colleges (4 colleges per university)
  // 50 offerings: 2 offerings per institution (25 * 2 = 50)
  // 6 semesters per offering, 10 subjects per semester => 300 scheme subjects per scheme * 5 schemes = 1,500 subjects
  // Wait: let's ensure 50 offerings across 25 institutions, 6 semesters, 10 subjects/sem = 1,500 offering-semester-subject slots
  // Let's create 25 schemes (or 5 shared schemes * 50 offerings): 5 schemes * 6 semesters * 10 subjects/sem = 300 scheme_subjects,
  // or 25 schemes * 6 semesters * 10 subjects/sem = 1,500 scheme_subjects (which also exceeds 1,000 rows!).
  const institutions = [];
  const relationships = [];
  const programs = [];
  const schemes = [];
  const adoptions = [];
  const offerings = [];
  const semesters = [];
  const schemeSubjects = [];
  const papers = [];

  for (let u = 0; u < 5; u += 1) {
    institutions.push({
      id: `uni-${u}`,
      code: `TEST_uni_${u}`,
      name: `TEST_University_${u}`,
      short_name: `TU${u}`,
      institution_type: 'university',
      district: 'Raipur',
      state: 'Chhattisgarh',
      is_active: true,
    });
  }
  for (let c = 0; c < 20; c += 1) {
    const uniIdx = c % 5;
    institutions.push({
      id: `col-${c}`,
      code: `TEST_col_${c}`,
      name: `TEST_College_${c}`,
      short_name: `TC${c}`,
      institution_type: 'affiliated_college',
      district: c % 2 === 0 ? 'Bilaspur' : 'Durg',
      state: 'Chhattisgarh',
      is_active: true,
    });
    relationships.push({
      id: `rel-${c}`,
      parent_institution_id: `uni-${uniIdx}`,
      child_institution_id: `col-${c}`,
      relationship_type: 'affiliated_to',
      valid_from: '2020-01-01',
      valid_until: null,
    });
  }

  for (let p = 0; p < 2; p += 1) {
    programs.push({ id: `prog-${p}`, name: `TEST_Program_${p}` });
  }

  // 25 schemes (1 per institution, shared across its 2 offerings? Better: 25 schemes * 6 sems * 10 subjects = 1,500 scheme_subjects!)
  for (let s = 0; s < 25; s += 1) {
    const schemeId = `sch-${s}`;
    schemes.push({ id: schemeId, name: `TEST_Scheme_${s}` });
    for (let sem = 1; sem <= 6; sem += 1) {
      const semId = `sem-${s}-${sem}`;
      semesters.push({ id: semId, academic_scheme_id: schemeId, semester_number: sem, name: `Semester ${sem}` });
      for (let sub = 0; sub < 10; sub += 1) {
        schemeSubjects.push({
          id: `sub-${s}-${sem}-${sub}`,
          academic_scheme_id: schemeId,
          semester_id: semId,
          subject_code: `SUB_${s}_${sem}_${sub}`,
          subject_name: `TEST_Subject ${s}-${sem}-${sub}`,
          semester: { id: semId, semester_number: sem, name: `Semester ${sem}` },
          is_active: true,
        });
      }
    }
  }

  // 50 offerings (2 per institution)
  let offIdx = 0;
  for (let i = 0; i < institutions.length; i += 1) {
    const inst = institutions[i];
    for (let k = 0; k < 2; k += 1) {
      const offId = `off-${offIdx}`;
      const progId = `prog-${k}`;
      const schemeId = `sch-${i}`;
      offerings.push({
        id: offId,
        institution_id: inst.id,
        academic_program_id: progId,
        code: `TEST_off_${k}`,
        display_name: `TEST_Offering_${k}`,
        academic_programs: { name: `TEST_Program_${k}` },
        is_active: true,
      });
      adoptions.push({
        id: `adopt-${offIdx}`,
        institution_course_offering_id: offId,
        academic_scheme_id: schemeId,
        is_current: true,
      });
      offIdx += 1;
    }
  }

  // 1,250 published papers distributed across schemeSubjects (> 1,000 PostgREST default limit!)
  for (let idx = 0; idx < 1250; idx += 1) {
    const subj = schemeSubjects[idx % schemeSubjects.length];
    const progId = `prog-${idx % 2}`;
    const isPrivateOnly = idx % 15 === 0;
    papers.push({
      id: `paper-${idx}`,
      academic_program_id: progId,
      academic_scheme_id: subj.academic_scheme_id,
      semester_id: subj.semester_id,
      scheme_subject_id: subj.id,
      offering_local_subject_id: null,
      examination_year: 2022 + (idx % 4),
      examination_session: 'Nov-Dec',
      examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
      assessment_type: { name: 'End Sem' },
      paper_student_categories: [{ student_category: isPrivateOnly ? 'private' : 'regular' }],
      is_published: true,
    });
  }

  return { institutions, relationships, offerings, adoptions, schemeSubjects, papers };
}

function createQueryBuilder(table, executor) {
  const ctx = { table, rangeArgs: null };
  const builder = {
    select() { return builder; },
    eq() { return builder; },
    in() { return builder; },
    lte() { return builder; },
    or() { return builder; },
    order() { return builder; },
    limit() { return builder; },
    range(from, to) { ctx.rangeArgs = [from, to]; return builder; },
    maybeSingle() { return Promise.resolve(executor(ctx)); },
    then(resolve, reject) { return Promise.resolve(executor(ctx)).then(resolve, reject); },
  };
  return builder;
}

async function runPro9SequentialSimulation(dataset) {
  // Models PRO-9's nested sequential algorithm with simulated PostgREST 1,000-row un-paginated cap
  let queryCount = 0;
  const timedQuery = async (fn) => {
    queryCount += 1;
    await delay(SIMULATED_QUERY_LATENCY_MS);
    return fn();
  };

  const t0 = performance.now();
  await timedQuery(() => ({ data: [{ key: 'feature_flag.previous_year_papers', value: 'true' }] }));

  // 1. listInstitutions (capped at 1000)
  const topInsts = await timedQuery(() =>
    dataset.institutions
      .filter((i) => i.institution_type === 'university' || i.institution_type === 'autonomous_college')
      .slice(0, POSTGREST_DEFAULT_LIMIT)
  );

  const destinations = new Map();
  const relsByParent = new Map();
  for (const r of dataset.relationships) {
    const arr = relsByParent.get(r.parent_institution_id) || [];
    arr.push(r);
    relsByParent.set(r.parent_institution_id, arr);
  }
  const instById = new Map(dataset.institutions.map((i) => [i.id, i]));

  for (const uni of topInsts) {
    if (uni.institution_type === 'university') {
      // listAffiliatedColleges: 3 sequential queries (uni + rels + direct offerings)
      await timedQuery(() => uni);
      const rels = await timedQuery(() => (relsByParent.get(uni.id) || []).slice(0, POSTGREST_DEFAULT_LIMIT));
      const directOffs = await timedQuery(() => dataset.offerings.filter((o) => o.institution_id === uni.id));
      if (directOffs.length > 0) destinations.set(uni.code, uni);
      for (const r of rels) {
        const child = instById.get(r.child_institution_id);
        if (child) destinations.set(child.code, child);
      }
    }
  }

  // Note: PRO-9 truncated scheme_subjects at 1,000 rows without pagination!
  const truncatedSchemeSubjects = dataset.schemeSubjects.slice(0, POSTGREST_DEFAULT_LIMIT);
  let visibleLeaves = 0;
  let visiblePapersCount = 0;

  for (const inst of destinations.values()) {
    // getInstitutionWithOfferings: 4 queries per institution
    await timedQuery(() => inst);
    const instOfferings = await timedQuery(() => dataset.offerings.filter((o) => o.institution_id === inst.id));
    await timedQuery(() => truncatedSchemeSubjects);
    await timedQuery(() => []);

    for (const off of instOfferings) {
      const offAdopts = dataset.adoptions.filter((a) => a.institution_course_offering_id === off.id);
      const schemeIds = new Set(offAdopts.map((a) => a.academic_scheme_id));
      const offSubjects = truncatedSchemeSubjects.filter((s) => schemeIds.has(s.academic_scheme_id));

      for (const subj of offSubjects) {
        // PRO-9 called listVisiblePapersForStudent sequentially for every subject leaf:
        // 2 pre-checks (institution + offering) + 1 papers query + 1 RPC (when candidates > 0)
        await timedQuery(() => inst);
        await timedQuery(() => off);
        const candidates = await timedQuery(() =>
          dataset.papers
            .filter(
              (p) =>
                p.academic_program_id === off.academic_program_id &&
                p.scheme_subject_id === subj.id
            )
            .slice(0, POSTGREST_DEFAULT_LIMIT)
        );
        if (candidates.length > 0) {
          // PRO-9 only checked 'regular'
          const regVisible = await timedQuery(() =>
            candidates.filter((p) =>
              p.paper_student_categories.some((c) => c.student_category === 'regular')
            )
          );
          if (regVisible.length > 0) {
            visibleLeaves += 1;
            visiblePapersCount += regVisible.length;
          }
        }
      }
    }
  }

  const durationMs = performance.now() - t0;
  return {
    queryCount,
    durationMs: Number(durationMs.toFixed(2)),
    truncatedSchemeSubjects: truncatedSchemeSubjects.length,
    visibleLeaves,
    visiblePapersCount,
  };
}

async function runPro10BatchedBenchmark(dataset) {
  benchState.queryCount = 0;
  benchState.flagsHandler = async () => {
    benchState.queryCount += 1;
    await delay(SIMULATED_QUERY_LATENCY_MS);
    return { previous_year_papers: true };
  };
  benchState.fromHandler = (_client, table) =>
    createQueryBuilder(table, async (ctx) => {
      benchState.queryCount += 1;
      await delay(SIMULATED_QUERY_LATENCY_MS);
      const map = {
        institutions: dataset.institutions,
        institution_relationships: dataset.relationships,
        institution_course_offerings: dataset.offerings,
        offering_scheme_adoptions: dataset.adoptions,
        scheme_subjects: dataset.schemeSubjects,
        offering_local_subjects: [],
        papers: dataset.papers,
      };
      const rows = map[table] || [];
      const [from, to] = ctx.rangeArgs || [0, rows.length - 1];
      return { data: rows.slice(from, to + 1), error: null };
    });
  benchState.rpcHandler = async (_name, payload) => {
    benchState.queryCount += 1;
    await delay(SIMULATED_QUERY_LATENCY_MS);
    const wanted = new Set(payload.p_paper_ids);
    const visible = dataset.papers
      .filter(
        (p) =>
          wanted.has(p.id) &&
          p.paper_student_categories.some((c) => c.student_category === payload.p_student_category)
      )
      .map((p) => ({ paper_id: p.id }));
    return { data: visible, error: null };
  };

  const t0 = performance.now();
  const discovery = await discoverEligibleCatalogue();
  const durationMs = performance.now() - t0;

  return {
    queryCount: benchState.queryCount,
    durationMs: Number(durationMs.toFixed(2)),
    discoveredUrls: discovery.locations.length,
  };
}

const dataset = buildSyntheticDataset();
assert.equal(dataset.institutions.length, 25);
assert.equal(dataset.offerings.length, 50);
assert.equal(dataset.schemeSubjects.length, 1500);
assert.equal(dataset.papers.length, 1250);

const before = await runPro9SequentialSimulation(dataset);
const after = await runPro10BatchedBenchmark(dataset);

const queryReductionPct = Number((((before.queryCount - after.queryCount) / before.queryCount) * 100).toFixed(2));
const speedup = Number((before.durationMs / Math.max(after.durationMs, 0.01)).toFixed(2));

console.log(JSON.stringify({
  syntheticScale: {
    institutions: dataset.institutions.length,
    offerings: dataset.offerings.length,
    semestersPerOffering: 6,
    subjectsPerSemester: 10,
    totalSchemeSubjects: dataset.schemeSubjects.length,
    totalPublishedPapers: dataset.papers.length,
    simulatedQueryLatencyMs: SIMULATED_QUERY_LATENCY_MS,
  },
  before_pro9_sequential: before,
  after_pro10_batched: after,
  comparison: {
    queryReductionPct,
    wallClockSpeedupX: speedup,
  },
}, null, 2));

assert.ok(after.queryCount < before.queryCount, 'PRO-10 must reduce total DB/RPC queries');
assert.ok(after.durationMs < before.durationMs, 'PRO-10 must reduce wall-clock duration');
assert.ok(after.discoveredUrls > 1000, `Expected >1000 untruncated URLs, got ${after.discoveredUrls}`);
