#!/usr/bin/env node
/**
 * Task 8.5 — AI Pipeline Inspection & Analytics Console End-to-End Suite
 *
 * Run with:
 *   node --conditions=react-server tests/integration/ai-pipeline-and-analytics-console.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import { runGroupAnalysis } from '../../lib/ai/historian.js';
import { getKolkataDateString } from '../../lib/admin/ai-analytics-guards.js';
import { assertSafeToRunTests, captureRealDataSnapshot, assertRealDataUnchanged } from '../../scripts/lib/real-data-guards.mjs';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (!k || process.env[k] !== undefined) continue;
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));

if (!assertDevEnv(process.env, process.cwd())) {
  process.exit(1);
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3027;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status < 500) return;
    } catch {
      // waiting
    }
    await sleep(250);
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms`);
}

function parseSetCookies(res) {
  const rawList =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const jar = new Map();
  for (const header of rawList) {
    const [pair] = header.split(';').map((s) => s.trim());
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    jar.set(pair.slice(0, eqIdx), pair.slice(eqIdx + 1));
  }
  return jar;
}

async function loginCookie(email, password) {
  const res = await fetch(`${BASE_URL}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const jar = parseSetCookies(res);
  return `cp_admin_access_token=${jar.get('cp_admin_access_token')}; cp_admin_refresh_token=${jar.get('cp_admin_refresh_token')}`;
}

async function run() {
  console.log('====================================================');
  console.log('TASK 8.5 AI PIPELINE & ANALYTICS CONSOLE SUITE');
  console.log('Target: Local Next.js server + Dev Ref inwwoxirmmmhtjpdeflm');
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  const createdVisitorIds = [];
  let createdBudgetSnapshot = null;
  let server = null;

  const pass = `Test85_${crypto.randomBytes(10).toString('hex')}!9`;
  const superEmail = `test_85_super_${nonce}@example.com`;
  const adminAEmail = `test_85_admin_a_${nonce}@example.com`;
  const editorAEmail = `test_85_editor_a_${nonce}@example.com`;
  const editorBEmail = `test_85_editor_b_${nonce}@example.com`;

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('[1/7] Booting Next.js production server...');
    server = spawn('npm', ['run', 'start', '--', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(`${BASE_URL}/admin/login`);
    console.log('  ✓ Server ready at', BASE_URL);

    console.log('\n[2/7] Seeding TEST_ institutions, multi-year papers, AI tree, groups, jobs & quota...');
    const { data: instRows, error: instErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-85-insta-${nonce}`,
          name: `TEST_ 85 Inst Alpha ${nonce}`,
          short_name: 'T85A',
          institution_type: 'autonomous_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
        {
          code: `test-85-instb-${nonce}`,
          name: `TEST_ 85 Inst Beta ${nonce}`,
          short_name: 'T85B',
          institution_type: 'affiliated_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*');
    if (instErr) throw instErr;
    const instA = instRows.find((r) => r.code.includes('insta'));
    const instB = instRows.find((r) => r.code.includes('instb'));
    createdInstitutionIds.push(instA.id, instB.id);

    const { data: progRows, error: pErr } = await serviceClient
      .from('academic_programs')
      .insert([
        {
          code: `test-85-bca-${nonce}`,
          name: `TEST_ 85 BCA ${nonce}`,
          award_name: 'BCA',
          degree_level: 'undergraduate',
          is_active: true,
        },
      ])
      .select('*');
    if (pErr) throw pErr;
    const prog = progRows[0];
    createdProgramIds.push(prog.id);

    const { data: schRows, error: sErr } = await serviceClient
      .from('academic_schemes')
      .insert([
        {
          code: `test-85-sch-${nonce}`,
          name: `TEST_ 85 Scheme ${nonce}`,
          authority_institution_id: instA.id,
          academic_program_id: prog.id,
          effective_batch_start: 2022,
          is_active: true,
        },
      ])
      .select('*');
    if (sErr) throw sErr;
    const scheme = schRows[0];
    createdSchemeIds.push(scheme.id);

    const { data: sem, error: semErr } = await serviceClient
      .from('semesters')
      .insert([
        { academic_scheme_id: scheme.id, semester_number: 1, name: 'Semester 1', display_order: 1 },
      ])
      .select('*')
      .single();
    if (semErr) throw semErr;

    const { data: subjRows, error: subErr } = await serviceClient
      .from('scheme_subjects')
      .insert([
        {
          academic_scheme_id: scheme.id,
          semester_id: sem.id,
          subject_code: `TEST85-ALGO-${nonce}`,
          subject_name: `TEST_ Algorithms ${nonce}`,
          is_active: true,
        },
        {
          academic_scheme_id: scheme.id,
          semester_id: sem.id,
          subject_code: `TEST85-OS-${nonce}`,
          subject_name: `TEST_ Operating Systems ${nonce}`,
          is_active: true,
        },
      ])
      .select('*');
    if (subErr) throw subErr;
    const subjAlgo = subjRows.find((r) => r.subject_code.includes('ALGO'));
    const subjOS = subjRows.find((r) => r.subject_code.includes('OS'));

    const { data: cats } = await serviceClient
      .from('examination_categories')
      .select('id, category_code');
    const semCat = cats.find((c) => c.category_code === 'semester_exam');

    // Insert 3 papers for Inst A (2023 published, 2024 published, 2025 pending) & 1 for Inst B
    const paperIds = {
      a2023: crypto.randomUUID(),
      a2024: crypto.randomUUID(),
      aPending: crypto.randomUUID(),
      b2024: crypto.randomUUID(),
    };
    createdPaperIds.push(...Object.values(paperIds));

    const mkPaperRow = (id, inst, subj, year, session, suffix, isPub = true) => ({
      id,
      conducting_institution_id: inst.id,
      examination_category_id: semCat.id,
      paper_variant: 'main',
      academic_program_id: prog.id,
      academic_scheme_id: scheme.id,
      semester_id: sem.id,
      scheme_subject_id: subj.id,
      examination_session: session,
      examination_year: year,
      original_filename: `TEST_85_${suffix}_${nonce}.pdf`,
      storage_bucket: 'papers',
      storage_path: `question-papers/${inst.code}/${prog.code}/${scheme.code}/semester-1/${subj.subject_code.toLowerCase()}/semester-exam/${suffix}-${year}.pdf`,
      mime_type: 'application/pdf',
      file_size_bytes: 2048,
      checksum_sha256: crypto.createHash('sha256').update(`${suffix}-${year}-${nonce}`).digest('hex'),
      is_published: isPub,
      published_at: isPub ? new Date().toISOString() : null,
    });

    const { error: pInsErr } = await serviceClient.from('papers').insert([
      mkPaperRow(paperIds.a2023, instA, subjAlgo, 2023, 'Winter 2023', 'algo_2023', true),
      mkPaperRow(paperIds.a2024, instA, subjAlgo, 2024, 'Winter 2024', 'algo_2024', true),
      mkPaperRow(paperIds.aPending, instA, subjAlgo, 2025, 'Winter 2025', 'algo_pending', true),
      mkPaperRow(paperIds.b2024, instB, subjOS, 2024, 'Winter 2024', 'os_instb_2024', true),
    ]);
    if (pInsErr) throw pInsErr;

    // Seed completed paper_intelligence & hierarchical tree (including synthesized parent + OR group + MCQ)
    const intelA2023Id = crypto.randomUUID();
    const intelA2024Id = crypto.randomUUID();
    const intelB2024Id = crypto.randomUUID();

    const { error: intelInsErr } = await serviceClient.from('paper_intelligence').insert([
      {
        id: intelA2023Id,
        paper_id: paperIds.a2023,
        status: 'completed',
        extracted_text: null,
        summary: { overview: '2023 Algorithms semester paper.', total_marks_detected: 70, exam_duration_minutes: 180 },
        syllabus_weightage: { 'Unit 1': 50, 'Unit 2': 50 },
        topic_frequency: { Dynamic_Programming: 2, Graph_Traversal: 1 },
        model_provider: 'google',
        model_name: 'gemini-3.5-flash-lite',
        prompt_version: 'v2.1',
        schema_version: 1,
        document_quality: { page_count: 2, is_scanned: false, overall_confidence: 0.96 },
        processed_at: new Date().toISOString(),
      },
      {
        id: intelA2024Id,
        paper_id: paperIds.a2024,
        status: 'completed',
        extracted_text: null,
        summary: {
          overview: '2024 Algorithms exam covering DP, Graphs, and Greedy algorithms.',
          total_marks_detected: 70,
          exam_duration_minutes: 180,
          instructions: ['Attempt all units.', 'Internal choice is provided per unit.'],
        },
        syllabus_weightage: { 'Unit 1': 45, 'Unit 2': 55 },
        topic_frequency: { Dynamic_Programming: 2, Greedy_Algorithms: 1 },
        model_provider: 'google',
        model_name: 'gemini-3.5-flash-lite',
        prompt_version: 'v2.1',
        schema_version: 1,
        document_quality: { page_count: 3, is_scanned: false, overall_confidence: 0.94, notes: 'Clean digital PDF' },
        processed_at: new Date().toISOString(),
      },
      {
        id: intelB2024Id,
        paper_id: paperIds.b2024,
        status: 'completed',
        extracted_text: null,
        summary: { overview: '2024 Inst B OS paper.' },
        syllabus_weightage: { 'Unit 1': 100 },
        topic_frequency: { Scheduling: 1 },
        model_provider: 'google',
        model_name: 'gemini-3.5-flash-lite',
        prompt_version: 'v2.1',
        schema_version: 1,
        document_quality: { page_count: 2, is_scanned: false, overall_confidence: 0.9 },
        processed_at: new Date().toISOString(),
      },
    ]);
    if (intelInsErr) throw intelInsErr;

    const synthParentId = crypto.randomUUID();
    const childAId = crypto.randomUUID();
    const childBId = crypto.randomUUID();
    const orGroupId = crypto.randomUUID();

    // Insert parent first, then children (respecting trg_paper_questions_parent_guard)
    const { error: qParentErr } = await serviceClient.from('paper_questions').insert([
      {
        id: synthParentId,
        paper_intelligence_id: intelA2024Id,
        parent_question_id: null,
        question_number: '1',
        question_text: '[Parent question not separately extracted]',
        marks: null,
        section_label: 'Section A',
        topic_tags: [],
        display_order: 1,
        extra_data: { synthesized: true, reason: 'missing_parent_auto_created' },
      },
      {
        id: crypto.randomUUID(),
        paper_intelligence_id: intelA2023Id,
        parent_question_id: null,
        question_number: '1(a)',
        question_text: 'Explain Dynamic Programming and optimal substructure property.',
        marks: 10,
        section_label: 'Section A',
        unit_reference: 'Unit 1',
        topic_tags: ['Dynamic Programming'],
        display_order: 1,
        question_type: 'descriptive',
        confidence: 0.95,
        extra_data: {},
      },
      {
        id: crypto.randomUUID(),
        paper_intelligence_id: intelB2024Id,
        parent_question_id: null,
        question_number: '1',
        question_text: 'Explain CPU round-robin scheduling.',
        marks: 10,
        section_label: 'Section A',
        unit_reference: 'Unit 1',
        topic_tags: ['Scheduling'],
        display_order: 1,
        question_type: 'descriptive',
        confidence: 0.92,
        extra_data: {},
      },
    ]);
    if (qParentErr) throw qParentErr;

    const { error: qChildErr } = await serviceClient.from('paper_questions').insert([
      {
        id: childAId,
        paper_intelligence_id: intelA2024Id,
        parent_question_id: synthParentId,
        or_group_id: orGroupId,
        question_number: '1(a)',
        question_text: 'Explain Dynamic Programming and optimal substructure property.',
        marks: 10,
        section_label: 'Section A',
        unit_reference: 'Unit 1',
        topic_tags: ['Dynamic Programming'],
        display_order: 2,
        question_type: 'descriptive',
        confidence: 0.97,
        extra_data: {},
      },
      {
        id: childBId,
        paper_intelligence_id: intelA2024Id,
        parent_question_id: synthParentId,
        or_group_id: orGroupId,
        question_number: '1(b)',
        question_text: 'Which greedy algorithm finds minimum spanning tree?',
        marks: 10,
        section_label: 'Section A',
        unit_reference: 'Unit 2',
        topic_tags: ['Greedy Algorithms'],
        display_order: 3,
        question_type: 'mcq',
        confidence: 0.91,
        extra_data: { mcq_options: ['Kruskal', 'BFS', 'Dijkstra', 'Bellman-Ford'] },
      },
    ]);
    if (qChildErr) throw qChildErr;

    // Create comparison groups via canonical RPC and run Historian analysis on Inst A 2-year group
    const { data: groupAId, error: gaErr } = await serviceClient.rpc('resolve_paper_comparison_group', {
      p_conducting_institution_id: instA.id,
      p_examination_category_id: semCat.id,
      p_academic_program_id: prog.id,
      p_academic_scheme_id: scheme.id,
      p_semester_id: sem.id,
      p_scheme_subject_id: subjAlgo.id,
      p_offering_local_subject_id: null,
      p_assessment_type_id: null,
    });
    if (gaErr) throw gaErr;

    const { data: groupBId, error: gbErr } = await serviceClient.rpc('resolve_paper_comparison_group', {
      p_conducting_institution_id: instB.id,
      p_examination_category_id: semCat.id,
      p_academic_program_id: prog.id,
      p_academic_scheme_id: scheme.id,
      p_semester_id: sem.id,
      p_scheme_subject_id: subjOS.id,
      p_offering_local_subject_id: null,
      p_assessment_type_id: null,
    });
    if (gbErr) throw gbErr;

    // Enqueue + claim + complete group_analysis for groupA using real Historian engine
    const { data: enqGroupRes } = await serviceClient.rpc('enqueue_group_analysis_job', {
      p_comparison_group_id: groupAId,
      p_force: true,
    });
    assert.equal(enqGroupRes?.enqueued, true);

    const workerRunId = crypto.randomUUID();
    const { data: claimedGroupJob } = await serviceClient.rpc('claim_next_paper_processing_job', {
      p_worker_run_id: workerRunId,
      p_lease_seconds: 120,
      p_job_type: 'group_analysis',
    });
    assert.equal(claimedGroupJob?.target_comparison_group_id, groupAId);

    const analysisA = await runGroupAnalysis({
      comparisonGroupId: groupAId,
      supabaseClient: serviceClient,
    });
    const { data: compGroupRes, error: compGroupErr } = await serviceClient.rpc(
      'complete_group_analysis_job',
      {
        p_job_id: claimedGroupJob.job_id,
        p_worker_run_id: workerRunId,
        p_cluster_assignments: analysisA.p_cluster_assignments,
        p_analytics: analysisA.p_analytics,
      }
    );
    if (compGroupErr) throw compGroupErr;
    assert.equal(compGroupRes?.completed, true);

    // Seed pending extraction job on paperAPending + dead_letter extraction job on paperA2024 + dead_letter group job on groupB
    const deadLetterPaperJobId = crypto.randomUUID();
    const deadLetterGroupJobId = crypto.randomUUID();
    const pendingPaperJobId = crypto.randomUUID();

    const { error: jobSeedErr } = await serviceClient.from('paper_processing_jobs').insert([
      {
        id: pendingPaperJobId,
        job_type: 'paper_extraction',
        paper_id: paperIds.aPending,
        status: 'pending',
        attempt_count: 0,
        max_attempts: 3,
      },
      {
        id: deadLetterPaperJobId,
        job_type: 'paper_extraction',
        paper_id: paperIds.a2024,
        status: 'dead_letter',
        attempt_count: 3,
        max_attempts: 3,
        finished_at: new Date().toISOString(),
        error_message: `TEST_85_Dead_Letter_Extraction_${nonce}`,
      },
      {
        id: deadLetterGroupJobId,
        job_type: 'group_analysis',
        target_comparison_group_id: groupBId,
        status: 'dead_letter',
        attempt_count: 3,
        max_attempts: 3,
        finished_at: new Date().toISOString(),
        error_message: `TEST_85_Dead_Letter_GroupB_${nonce}`,
      },
    ]);
    if (jobSeedErr) throw jobSeedErr;

    // Seed temporary visitor_identities + ai_quota_daily + ai_usage_ledger + ai_provider_budget_daily
    const todayStr = getKolkataDateString();
    const { data: beforeBudget } = await serviceClient
      .from('ai_provider_budget_daily')
      .select('id, tokens_used')
      .eq('budget_date', todayStr)
      .maybeSingle();
    createdBudgetSnapshot = beforeBudget ? { existed: true, tokens_used: beforeBudget.tokens_used } : { existed: false };

    await serviceClient
      .from('ai_provider_budget_daily')
      .upsert(
        { budget_date: todayStr, tokens_used: (beforeBudget?.tokens_used || 0) + 1250 },
        { onConflict: 'budget_date' }
      );

    const guestVisId = crypto.randomUUID();
    const authVisId = crypto.randomUUID();
    createdVisitorIds.push(guestVisId, authVisId);

    await serviceClient.from('visitor_identities').insert([
      { id: guestVisId, linked_account_id: null },
      { id: authVisId, linked_account_id: crypto.randomUUID() },
    ]);

    const { data: qDailyRows } = await serviceClient
      .from('ai_quota_daily')
      .insert([
        { visitor_identity_id: guestVisId, quota_date: todayStr, limit_tokens: 300, tokens_reserved: 200, tokens_used: 180 },
        { visitor_identity_id: authVisId, quota_date: todayStr, limit_tokens: 900, tokens_reserved: 500, tokens_used: 420 },
      ])
      .select('id, visitor_identity_id');

    const gDaily = qDailyRows.find((r) => r.visitor_identity_id === guestVisId);
    const aDaily = qDailyRows.find((r) => r.visitor_identity_id === authVisId);

    await serviceClient.from('ai_usage_ledger').insert([
      {
        visitor_identity_id: guestVisId,
        quota_daily_id: gDaily.id,
        status: 'completed',
        tokens_reserved: 200,
        input_tokens: 140,
        output_tokens: 40,
        completed_at: new Date().toISOString(),
      },
      {
        visitor_identity_id: authVisId,
        quota_daily_id: aDaily.id,
        status: 'failed',
        tokens_reserved: 240,
        error_message: 'TEST_simulated_error',
        completed_at: new Date().toISOString(),
      },
    ]);

    // Provision users
    async function createRoleUser(email, role, instId = null) {
      const { data: u, error: uErr } = await serviceClient.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        app_metadata: { must_change_password: false },
      });
      if (uErr) throw uErr;
      createdUserIds.push(u.user.id);
      await serviceClient.from('admin_roles').insert([
        { user_id: u.user.id, role, institution_id: instId, is_active: true },
      ]);
      return { id: u.user.id, cookie: await loginCookie(email, pass) };
    }

    const superUser = await createRoleUser(superEmail, 'super_admin', null);
    const adminA = await createRoleUser(adminAEmail, 'institution_admin', instA.id);
    const editorA = await createRoleUser(editorAEmail, 'paper_editor', instA.id);
    const editorB = await createRoleUser(editorBEmail, 'paper_editor', instB.id);
    console.log('  ✓ Seeded multi-year papers, question tree, clusters, analytics, jobs & quota fixtures.');

    // ------------------------------------------------------------------
    // 3. Part A: Per-Paper Intelligence Tree & Cross-Institution Scoping
    // ------------------------------------------------------------------
    console.log('\n[3/7] Testing Part A: Per-paper intelligence tree, pending state & scoping...');

    for (const [label, cookie] of [
      ['super_admin', superUser.cookie],
      ['instA institution_admin', adminA.cookie],
      ['instA paper_editor', editorA.cookie],
    ]) {
      const apiRes = await fetch(`${BASE_URL}/api/admin/papers/${paperIds.a2024}/intelligence`, {
        headers: { Cookie: cookie, Origin: BASE_URL },
      });
      assert.equal(apiRes.status, 200, `${label} must get 200 on own paper intelligence API`);
      const apiJson = await apiRes.json();
      assert.equal(apiJson.questionTree.totalCount, 3);
      assert.equal(apiJson.questionTree.synthesizedCount, 1);
      assert.equal(apiJson.questionTree.orGroupCount, 1);
      assert.equal(apiJson.questionTree.roots.length, 1);
      assert.equal(apiJson.questionTree.roots[0].isSynthesized, true);
      assert.equal(apiJson.questionTree.roots[0].children.length, 2);
      assert.deepEqual(apiJson.questionTree.roots[0].children[1].extra_data.mcq_options, [
        'Kruskal',
        'BFS',
        'Dijkstra',
        'Bellman-Ford',
      ]);
      assert.equal(apiJson.comparisonGroup.id, groupAId);

      // SSR page check
      const ssrRes = await fetch(`${BASE_URL}/admin/papers/${paperIds.a2024}/intelligence`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(ssrRes.status, 200);
      const html = await ssrRes.text();
      assert.ok(html.includes('Synthesized Placeholder'));
      assert.ok(html.includes('OR Group #1'));
      assert.ok(html.includes('Extracted Questions Tree'));

      // Pending paper graceful state
      const pendSsr = await fetch(`${BASE_URL}/admin/papers/${paperIds.aPending}/intelligence`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(pendSsr.status, 200);
      const pendHtml = await pendSsr.text();
      assert.ok(pendHtml.includes('Not Processed Yet'));
    }

    // Cross-institution rejection on paper intelligence API + SSR
    const crossIntelApi = await fetch(
      `${BASE_URL}/api/admin/papers/${paperIds.a2024}/intelligence`,
      { headers: { Cookie: editorB.cookie, Origin: BASE_URL } }
    );
    assert.equal(crossIntelApi.status, 403, 'Inst B editor must get 403 on Inst A intelligence API');

    const crossIntelSsr = await fetch(
      `${BASE_URL}/admin/papers/${paperIds.a2024}/intelligence`,
      { headers: { Cookie: editorB.cookie }, redirect: 'manual' }
    );
    assert.equal(crossIntelSsr.status, 307);
    assert.ok((crossIntelSsr.headers.get('location') || '').includes('/admin/unauthorized'));
    console.log('  ✓ Part A hierarchy tree, synthesized marker, pending state & 403 isolation verified.');

    // ------------------------------------------------------------------
    // 4. Part B: AI Pipeline Dashboard + Scoped Queues + Manual Retry
    // ------------------------------------------------------------------
    console.log('\n[4/7] Testing Part B: AI Pipeline queue counts, scoping & manual job retry...');

    const superAiRes = await fetch(`${BASE_URL}/api/admin/ai`, {
      headers: { Cookie: superUser.cookie, Origin: BASE_URL },
    });
    assert.equal(superAiRes.status, 200);
    const superAi = await superAiRes.json();
    assert.ok(superAi.queueCounts.byType.paper_extraction.pending >= 1);
    assert.ok(superAi.queueCounts.byType.paper_extraction.dead_letter >= 1);
    assert.ok(superAi.queueCounts.byType.group_analysis.completed >= 1);
    assert.ok(superAi.queueCounts.byType.group_analysis.dead_letter >= 1);
    assert.ok(superAi.globalBudget && superAi.globalBudget.tokens_used_today >= 1250);

    for (const [label, cookie] of [
      ['instA institution_admin', adminA.cookie],
      ['instA paper_editor', editorA.cookie],
    ]) {
      const scopedAiRes = await fetch(`${BASE_URL}/api/admin/ai`, {
        headers: { Cookie: cookie, Origin: BASE_URL },
      });
      assert.equal(scopedAiRes.status, 200);
      const scopedAi = await scopedAiRes.json();
      assert.equal(scopedAi.readOnly, true);
      assert.equal(scopedAi.canRetry, false);
      assert.equal(scopedAi.globalBudget, null);
      assert.equal(
        scopedAi.deadLetterJobs.some((j) => j.id === deadLetterGroupJobId),
        false,
        `${label} must not see Inst B dead-letter job`
      );
      assert.equal(
        scopedAi.deadLetterJobs.some((j) => j.id === deadLetterPaperJobId),
        true,
        `${label} should see Inst A dead-letter job read-only`
      );

      // Crafted foreign institution_id -> 403
      const crossAiQuery = await fetch(`${BASE_URL}/api/admin/ai?institution_id=${instB.id}`, {
        headers: { Cookie: cookie, Origin: BASE_URL },
      });
      assert.equal(crossAiQuery.status, 403);

      // Scoped SSR /admin/ai must not leak Inst B or render Retry button
      const aiSsrRes = await fetch(`${BASE_URL}/admin/ai`, { headers: { Cookie: cookie } });
      assert.equal(aiSsrRes.status, 200);
      const aiHtml = await aiSsrRes.text();
      assert.equal(aiHtml.includes(instB.name), false);
      assert.equal(aiHtml.includes('Retry Job'), false);

      // Manual retry MUST return 403 for institution_admin and paper_editor
      const forbiddenRetry = await fetch(`${BASE_URL}/api/admin/ai/jobs/retry`, {
        method: 'POST',
        headers: { Cookie: cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_id: deadLetterPaperJobId }),
      });
      assert.equal(forbiddenRetry.status, 403, `${label} must get 403 on manual retry`);
    }

    // Super admin retries Inst A dead_letter paper_extraction job
    const superRetryRes = await fetch(`${BASE_URL}/api/admin/ai/jobs/retry`, {
      method: 'POST',
      headers: { Cookie: superUser.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: deadLetterPaperJobId }),
    });
    const superRetryJson = await superRetryRes.json();
    assert.equal(superRetryRes.status, 200, `Retry failed: ${JSON.stringify(superRetryJson)}`);
    assert.ok(superRetryJson.new_job_id);

    // Verify Task 7.1 invariants: old dead_letter row preserved with attempt_count=3; new row pending with attempt_count=0
    const [{ data: oldJobRow }, { data: newJobRow }] = await Promise.all([
      serviceClient
        .from('paper_processing_jobs')
        .select('id, status, attempt_count, max_attempts')
        .eq('id', deadLetterPaperJobId)
        .single(),
      serviceClient
        .from('paper_processing_jobs')
        .select('id, status, attempt_count, max_attempts, lease_expires_at, worker_run_id')
        .eq('id', superRetryJson.new_job_id)
        .single(),
    ]);
    assert.equal(oldJobRow.status, 'dead_letter');
    assert.equal(oldJobRow.attempt_count, 3);
    assert.equal(newJobRow.status, 'pending');
    assert.equal(newJobRow.attempt_count, 0);
    assert.equal(newJobRow.max_attempts, 3);
    assert.equal(newJobRow.lease_expires_at, null);
    assert.equal(newJobRow.worker_run_id, null);

    // Duplicate retry while pending job exists -> 409 Conflict
    const dupRetryRes = await fetch(`${BASE_URL}/api/admin/ai/jobs/retry`, {
      method: 'POST',
      headers: { Cookie: superUser.cookie, Origin: BASE_URL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: deadLetterPaperJobId }),
    });
    assert.equal(dupRetryRes.status, 409);

    // Verify claiming the retried job via Task 7.1 RPC increments attempt_count 0 -> 1 and sets lease
    const claimWorkerRunId = crypto.randomUUID();
    let claimedTargetRetry = null;
    for (let i = 0; i < 5; i += 1) {
      const { data: claimed, error: claimErr } = await serviceClient.rpc(
        'claim_next_paper_processing_job',
        {
          p_worker_run_id: claimWorkerRunId,
          p_lease_seconds: 120,
          p_job_type: 'paper_extraction',
        }
      );
      if (claimErr) throw claimErr;
      if (!claimed) break;
      if (claimed.job_id === superRetryJson.new_job_id) {
        claimedTargetRetry = claimed;
        break;
      }
    }
    assert.ok(claimedTargetRetry, 'Expected newly retried job to be claimable via claim_next_paper_processing_job');
    assert.equal(claimedTargetRetry.attempt_count, 1);
    assert.ok(claimedTargetRetry.lease_expires_at);
    assert.equal(claimedTargetRetry.worker_run_id, claimWorkerRunId);

    // Verify AI_JOB_MANUAL_RETRY_ENQUEUED audit log exists
    const { data: retryAudit } = await serviceClient
      .from('audit_logs')
      .select('action, entity_id')
      .eq('entity_id', superRetryJson.new_job_id)
      .eq('action', 'AI_JOB_MANUAL_RETRY_ENQUEUED');
    assert.equal(retryAudit?.length, 1);
    console.log('  ✓ Part B queue health, dead-letter scoping, super_admin-only retry & Task 7.1 attempt invariants verified.');

    // ------------------------------------------------------------------
    // 5. Part C: Analytics Console + Group Drill-Down + Usage Snapshot
    // ------------------------------------------------------------------
    console.log('\n[5/7] Testing Part C: Comparison groups, multi-year drill-down, usage snapshot & scoping...');

    const superAnaRes = await fetch(`${BASE_URL}/api/admin/analytics?group=${groupAId}`, {
      headers: { Cookie: superUser.cookie, Origin: BASE_URL },
    });
    assert.equal(superAnaRes.status, 200);
    const superAna = await superAnaRes.json();
    assert.ok(superAna.systemUsageSnapshot);
    assert.ok(superAna.systemUsageSnapshot.tiers.guest.active_identities >= 1);
    assert.ok(superAna.systemUsageSnapshot.tiers.authenticated.active_identities >= 1);
    assert.ok(superAna.systemUsageSnapshot.ledger_today.total_requests >= 2);
    assert.equal(superAna.systemUsageSnapshot.visitor_identities, undefined);

    const detail = superAna.selectedGroupDetail;
    assert.ok(detail);
    assert.deepEqual(detail.group.years_covered, [2023, 2024, 2025]);
    assert.ok(detail.analytics.year_trends.by_year['2023']);
    assert.ok(detail.analytics.year_trends.by_year['2024']);
    assert.ok(
      detail.clusters.some((c) => c.years.includes(2023) && c.years.includes(2024)),
      'Expected recurring cluster spanning 2023 and 2024'
    );

    // Scoped access for Inst A admin & editor
    for (const [label, cookie] of [
      ['instA institution_admin', adminA.cookie],
      ['instA paper_editor', editorA.cookie],
    ]) {
      const anaRes = await fetch(`${BASE_URL}/api/admin/analytics?group=${groupAId}`, {
        headers: { Cookie: cookie, Origin: BASE_URL },
      });
      assert.equal(anaRes.status, 200);
      const ana = await anaRes.json();
      assert.equal(ana.readOnly, true);
      assert.equal(ana.systemUsageSnapshot, null);
      assert.equal(
        ana.groups.some((g) => g.id === groupBId),
        false,
        `${label} must not see Inst B comparison group`
      );

      // Crafted cross-institution ?group=groupBId -> 403
      const crossGrpApi = await fetch(`${BASE_URL}/api/admin/analytics?group=${groupBId}`, {
        headers: { Cookie: cookie, Origin: BASE_URL },
      });
      assert.equal(crossGrpApi.status, 403, `${label} must get 403 on Inst B comparison group`);

      // Crafted cross-institution ?institution_id=instB.id -> 403
      const crossInstAna = await fetch(
        `${BASE_URL}/api/admin/analytics?institution_id=${instB.id}`,
        { headers: { Cookie: cookie, Origin: BASE_URL } }
      );
      assert.equal(crossInstAna.status, 403);

      // Crafted SSR /admin/analytics?group=groupBId -> 307 redirect to unauthorized
      const crossGrpSsr = await fetch(`${BASE_URL}/admin/analytics?group=${groupBId}`, {
        headers: { Cookie: cookie },
        redirect: 'manual',
      });
      assert.equal(crossGrpSsr.status, 307);
      assert.ok((crossGrpSsr.headers.get('location') || '').includes('/admin/unauthorized'));

      // Own SSR /admin/analytics -> 200 and zero Inst B leak
      const ownSsr = await fetch(`${BASE_URL}/admin/analytics?group=${groupAId}`, {
        headers: { Cookie: cookie },
      });
      assert.equal(ownSsr.status, 200);
      const html = await ownSsr.text();
      assert.ok(html.includes('Comparison Groups'));
      assert.equal(html.includes(instB.name), false);
    }
    console.log('  ✓ Part C comparison groups, multi-year drill-down, aggregated usage snapshot & 403 isolation verified.');

    // ------------------------------------------------------------------
    // 6. Public Site & Phase 7 AI Route Smoke Check
    // ------------------------------------------------------------------
    console.log('\n[6/7] Smoke checking public homepage & Phase 7 AI route...');
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    const paRes = await fetch(
      `${BASE_URL}/api/ai/paper-analysis?paper_id=${paperIds.a2024}&institution=${instA.id}&category=regular`
    );
    assert.equal(paRes.status, 403, 'Unadopted test offering remains safely blocked on public AI endpoint');
    console.log('  ✓ Public homepage and Phase 7 AI endpoint unaffected.');

    console.log('\n====================================================');
    console.log('ALL TASK 8.5 VERIFICATION TESTS PASSED!');
    console.log('====================================================\n');
  } finally {
    console.log('[7/7] Cleaning up all synthetic TEST_ fixtures...');
    try {
      if (createdVisitorIds.length > 0) {
        await serviceClient.from('ai_usage_ledger').delete().in('visitor_identity_id', createdVisitorIds);
        await serviceClient.from('ai_quota_daily').delete().in('visitor_identity_id', createdVisitorIds);
        await serviceClient.from('visitor_identities').delete().in('id', createdVisitorIds);
      }
      if (createdBudgetSnapshot) {
        const todayStr = getKolkataDateString();
        if (!createdBudgetSnapshot.existed) {
          await serviceClient.from('ai_provider_budget_daily').delete().eq('budget_date', todayStr);
        } else {
          await serviceClient
            .from('ai_provider_budget_daily')
            .update({ tokens_used: createdBudgetSnapshot.tokens_used })
            .eq('budget_date', todayStr);
        }
      }
      await cleanupVerifiedTestFixtures(serviceClient, {
        institutionIds: createdInstitutionIds,
        programIds: createdProgramIds,
        schemeIds: createdSchemeIds,
        paperIds: createdPaperIds,
        userIds: createdUserIds,
        includeEmailPrefixes: ['test_85_', 'test_admin_', 'test_user_', 'probe_auth_'],
      });
      console.log('  ✓ Safe cleanup complete.');
    } catch (cleanErr) {
      console.error('Cleanup warning:', cleanErr.message);
    }
    if (server) {
      server.kill('SIGTERM');
    }
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'ai-pipeline-and-analytics-console.mjs');
    }
}

run().catch((err) => {
  console.error('TASK 8.5 SUITE FAILED:', err);
  process.exit(1);
});
