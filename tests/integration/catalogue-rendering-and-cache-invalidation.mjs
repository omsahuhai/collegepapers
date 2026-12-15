#!/usr/bin/env node
/**
 * Task 10.2 — Batched Visibility Parity, Narrowed Catalogue SSR,
 * AI Peer Visibility, >1000-Row Admin List Filter & Curriculum Count RPC Suite
 *
 * Run with:
 *   node --env-file=.env tests/integration/catalogue-rendering-and-cache-invalidation.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import {
  assertSafeToRunTests,
  captureRealDataSnapshot,
  assertRealDataUnchanged,
} from '../../scripts/lib/real-data-guards.mjs';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export default {};',
      };
    }
    return nextResolve(specifier, context);
  },
});

const { retrieveAssistantEvidence } = await import('../../lib/ai/assistant.js');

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
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_PUB_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const serviceClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anonClient = createClient(SUPABASE_URL, SUPABASE_PUB_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORT = 3037;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IS_DEV_DEPLOYMENT =
  process.env.VERCEL_ENV === 'preview' ||
  process.env.NEXT_PUBLIC_COLLEGEPAPERS_ENV === 'development';

if (
  IS_DEV_DEPLOYMENT &&
  (!process.env.DEV_ACCESS_PASSWORD || process.env.DEV_ACCESS_PASSWORD.length < 32)
) {
  throw new Error('Development access gate credential is required for this hosted suite');
}

async function fetch(url, options = {}) {
  if (!String(url).startsWith(`${BASE_URL}/`) || !process.env.DEV_ACCESS_PASSWORD) {
    return globalThis.fetch(url, options);
  }
  const headers = new Headers(options.headers);
  headers.set('x-collegepapers-development-access', process.env.DEV_ACCESS_PASSWORD);
  return globalThis.fetch(url, { ...options, headers });
}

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
  const rawList = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const jar = new Map();
  for (const h of rawList) {
    const [pair] = h.split(';').map((s) => s.trim());
    const eqIdx = pair.indexOf('=');
    if (eqIdx > 0) jar.set(pair.slice(0, eqIdx), pair.slice(eqIdx + 1));
  }
  return jar;
}

async function run() {
  console.log('====================================================');
  console.log('TASK 10.2 & PRO-10 CACHE INVALIDATION VERIFICATION SUITE');
  console.log('Target: Local Next.js server + Dev Ref ezbssbftfoxedcgshpjn');
  console.log('====================================================\n');

  const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdUserIds = [];
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  let server = null;

  await assertSafeToRunTests(serviceClient);
  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('[1/6] Booting Next.js production server...');
    server = spawn('npx', ['next', 'start', '-p', String(PORT)], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(`${BASE_URL}/`);
    console.log('  ✓ Server ready at', BASE_URL);

    console.log('\n[2/6] Seeding TEST_ hierarchy (University + 2 Affiliated Colleges + Subjects + Papers + D1a Overrides)...');
    const { data: examCats } = await serviceClient.from('examination_categories').select('id, category_code');
    const semCatId = examCats.find((c) => c.category_code === 'semester_exam')?.id;
    const intCatId = examCats.find((c) => c.category_code === 'internal_exams')?.id;
    assert.ok(semCatId && intCatId, 'Expected semester_exam and internal_exams categories');

    const { data: instRows, error: instErr } = await serviceClient
      .from('institutions')
      .insert([
        {
          code: `test-102-uni-${nonce}`,
          name: `TEST_ 10.2 University ${nonce}`,
          short_name: 'T102U',
          institution_type: 'university',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
        {
          code: `test-102-cola-${nonce}`,
          name: `TEST_ 10.2 College A ${nonce}`,
          short_name: 'T102A',
          institution_type: 'affiliated_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
        {
          code: `test-102-colb-${nonce}`,
          name: `TEST_ 10.2 College B ${nonce}`,
          short_name: 'T102B',
          institution_type: 'affiliated_college',
          state: 'Chhattisgarh',
          country_code: 'IN',
          is_active: true,
        },
      ])
      .select('*');
    if (instErr) throw instErr;

    const uni = instRows.find((r) => r.code.includes('-uni-'));
    const colA = instRows.find((r) => r.code.includes('-cola-'));
    const colB = instRows.find((r) => r.code.includes('-colb-'));
    createdInstitutionIds.push(uni.id, colA.id, colB.id);

    const { error: relErr } = await serviceClient.from('institution_relationships').insert([
      {
        parent_institution_id: uni.id,
        child_institution_id: colA.id,
        relationship_type: 'affiliated_to',
        valid_from: '2020-01-01',
      },
      {
        parent_institution_id: uni.id,
        child_institution_id: colB.id,
        relationship_type: 'affiliated_to',
        valid_from: '2020-01-01',
      },
    ]);
    if (relErr) throw relErr;

    const { data: prog, error: pErr } = await serviceClient
      .from('academic_programs')
      .insert({
        code: `test-102-prog-${nonce}`,
        name: `TEST_ 10.2 Program ${nonce}`,
        award_name: 'BCA',
        degree_level: 'undergraduate',
        is_active: true,
      })
      .select()
      .single();
    if (pErr) throw pErr;
    createdProgramIds.push(prog.id);

    const { data: scheme, error: sErr } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: `test-102-sch-${nonce}`,
        name: `TEST_ 10.2 Scheme ${nonce}`,
        authority_institution_id: uni.id,
        academic_program_id: prog.id,
        effective_batch_start: 2022,
        is_active: true,
      })
      .select()
      .single();
    if (sErr) throw sErr;
    createdSchemeIds.push(scheme.id);

    const { data: sem1, error: semErr } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();
    if (semErr) throw semErr;

    const { data: subj1, error: subErr } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        subject_code: `T102S1-${nonce.slice(-4)}`,
        subject_name: `TEST_ 10.2 Subject One ${nonce}`,
        subject_type: 'theory',
        credits: 4,
        is_active: true,
      })
      .select()
      .single();
    if (subErr) throw subErr;

    const { data: offRows, error: oErr } = await serviceClient
      .from('institution_course_offerings')
      .insert([
        {
          institution_id: uni.id,
          academic_program_id: prog.id,
          awarding_institution_id: uni.id,
          examination_authority_id: uni.id,
          code: `test-102-off-u-${nonce}`,
          display_name: 'BCA (Univ)',
          is_active: true,
        },
        {
          institution_id: colA.id,
          academic_program_id: prog.id,
          awarding_institution_id: uni.id,
          examination_authority_id: uni.id,
          code: `test-102-off-a-${nonce}`,
          display_name: 'BCA (Col A)',
          is_active: true,
        },
        {
          institution_id: colB.id,
          academic_program_id: prog.id,
          awarding_institution_id: uni.id,
          examination_authority_id: uni.id,
          code: `test-102-off-b-${nonce}`,
          display_name: 'BCA (Col B)',
          is_active: true,
        },
      ])
      .select('*');
    if (oErr) throw oErr;

    const offU = offRows.find((o) => o.institution_id === uni.id);
    const offA = offRows.find((o) => o.institution_id === colA.id);
    const offB = offRows.find((o) => o.institution_id === colB.id);

    const { error: adoptErr } = await serviceClient.from('offering_scheme_adoptions').insert([
      { institution_course_offering_id: offU.id, academic_scheme_id: scheme.id, batch_start: 2022, is_current: true },
      { institution_course_offering_id: offA.id, academic_scheme_id: scheme.id, batch_start: 2022, is_current: true },
      { institution_course_offering_id: offB.id, academic_scheme_id: scheme.id, batch_start: 2022, is_current: true },
    ]);
    if (adoptErr) throw adoptErr;

    const { data: assessType, error: atErr } = await serviceClient
      .from('assessment_types')
      .insert({
        institution_id: colA.id,
        examination_category_id: intCatId,
        name: `TEST_102_Midterm_${nonce}`,
        code: `t102-mid-${nonce.slice(-4)}`,
        is_active: true,
      })
      .select()
      .single();
    if (atErr) throw atErr;

    const sha = (tag) => crypto.createHash('sha256').update(`${nonce}_${tag}`).digest('hex');

    // Insert 5 distinct visibility-scenario papers
    const paperSpecs = [
      {
        key: 'uniSharedBoth',
        conducting_institution_id: uni.id,
        examination_category_id: semCatId,
        assessment_type_id: null,
        examination_session: 'May-Jun 2024',
        examination_year: 2024,
        title: `TEST_ 10.2 Uni Shared Reg+Priv ${nonce}`,
        is_published: true,
        cats: ['regular', 'private'],
      },
      {
        key: 'uniExcludedForColA',
        conducting_institution_id: uni.id,
        examination_category_id: semCatId,
        assessment_type_id: null,
        examination_session: 'May-Jun 2023',
        examination_year: 2023,
        title: `TEST_ 10.2 Uni D1a Excluded For Col A ${nonce}`,
        is_published: true,
        cats: ['regular'],
      },
      {
        key: 'uniPrivateOnly',
        conducting_institution_id: uni.id,
        examination_category_id: semCatId,
        assessment_type_id: null,
        examination_session: 'May-Jun 2022',
        examination_year: 2022,
        title: `TEST_ 10.2 Uni Private Only ${nonce}`,
        is_published: true,
        cats: ['private'],
      },
      {
        key: 'colAInternal',
        conducting_institution_id: colA.id,
        examination_category_id: intCatId,
        assessment_type_id: assessType.id,
        examination_session: 'Midterm 2024',
        examination_year: 2024,
        title: `TEST_ 10.2 Col A Internal Regular ${nonce}`,
        is_published: true,
        cats: ['regular'],
      },
      {
        key: 'uniDraft',
        conducting_institution_id: uni.id,
        examination_category_id: semCatId,
        assessment_type_id: null,
        examination_session: 'May-Jun 2021',
        examination_year: 2021,
        title: `TEST_ 10.2 Uni Draft Unpublished ${nonce}`,
        is_published: false,
        cats: ['regular', 'private'],
      },
    ];

    const papersByKey = {};
    for (const spec of paperSpecs) {
      const { data: pRow, error: pInsErr } = await serviceClient
        .from('papers')
        .insert({
          conducting_institution_id: spec.conducting_institution_id,
          examination_category_id: spec.examination_category_id,
          assessment_type_id: spec.assessment_type_id,
          academic_program_id: prog.id,
          academic_scheme_id: scheme.id,
          semester_id: sem1.id,
          scheme_subject_id: subj1.id,
          examination_session: spec.examination_session,
          examination_year: spec.examination_year,
          title: spec.title,
          storage_bucket: 'papers',
          storage_path: `question-papers/test-102-${nonce}/${spec.key}.pdf`,
          original_filename: `TEST_102_${spec.key}_${nonce}.pdf`,
          mime_type: 'application/pdf',
          file_size_bytes: 1024,
          checksum_sha256: sha(spec.key),
          is_published: spec.is_published,
          published_at: spec.is_published ? new Date().toISOString() : null,
        })
        .select()
        .single();
      if (pInsErr) throw pInsErr;
      createdPaperIds.push(pRow.id);
      papersByKey[spec.key] = pRow;

      const { error: catInsErr } = await serviceClient
        .from('paper_student_categories')
        .insert(spec.cats.map((c) => ({ paper_id: pRow.id, student_category: c })));
      if (catInsErr) throw catInsErr;
    }

    // D1a override: exclude `uniExcludedForColA` for Col A specifically
    const { error: ovErr } = await serviceClient.from('paper_institution_visibility').insert({
      paper_id: papersByKey.uniExcludedForColA.id,
      institution_id: colA.id,
      source: 'manual',
      decision: 'exclude',
    });
    if (ovErr) throw ovErr;

    console.log('\n[3/6] Verifying SQL batch RPC parity vs is_paper_visible_to_institution & SSR student funnel...');
    const allFiveIds = createdPaperIds.slice();
    for (const targetInst of [
      { label: 'University', row: uni },
      { label: 'College A', row: colA },
      { label: 'College B', row: colB },
    ]) {
      for (const cat of ['regular', 'private']) {
        const [{ data: batchIds, error: bErr }, singleFlags] = await Promise.all([
          serviceClient.rpc('filter_visible_papers_for_institution', {
            p_paper_ids: allFiveIds,
            p_institution_id: targetInst.row.id,
            p_student_category: cat,
          }),
          Promise.all(
            allFiveIds.map(async (pid) => {
              const { data, error } = await serviceClient.rpc('is_paper_visible_to_institution', {
                p_paper_id: pid,
                p_institution_id: targetInst.row.id,
                p_student_category: cat,
              });
              if (error) throw error;
              return data === true ? pid : null;
            })
          ),
        ]);
        if (bErr) throw bErr;
        const batchSet = [...new Set((batchIds || []).map((r) => r.paper_id))].sort();
        const singleSet = singleFlags.filter(Boolean).sort();
        assert.deepEqual(
          batchSet,
          singleSet,
          `Batch vs single RPC mismatch for ${targetInst.label} (${cat})`
        );
      }
    }

    // Verify GET /api/papers/list enforces every rule
    async function fetchVisibleIds(instId, cat) {
      const r = await fetch(
        `${BASE_URL}/api/papers/list?institution_id=${instId}&subject_id=${subj1.id}&student_category=${cat}`
      );
      assert.equal(r.status, 200);
      const j = await r.json();
      return (j.papers || []).map((p) => p.id);
    }

    const colAReg = await fetchVisibleIds(colA.id, 'regular');
    assert.ok(colAReg.includes(papersByKey.uniSharedBoth.id), 'Col A regular sees shared uni paper');
    assert.ok(colAReg.includes(papersByKey.colAInternal.id), 'Col A regular sees own internal paper');
    assert.equal(colAReg.includes(papersByKey.uniExcludedForColA.id), false, 'Col A D1a exclude respected');
    assert.equal(colAReg.includes(papersByKey.uniPrivateOnly.id), false, 'Col A regular excludes private-only paper');
    assert.equal(colAReg.includes(papersByKey.uniDraft.id), false, 'Draft paper excluded');

    const colAPriv = await fetchVisibleIds(colA.id, 'private');
    assert.ok(colAPriv.includes(papersByKey.uniSharedBoth.id), 'Col A private sees shared reg+priv uni paper');
    assert.ok(colAPriv.includes(papersByKey.uniPrivateOnly.id), 'Col A private sees private-only uni paper');
    assert.equal(colAPriv.includes(papersByKey.colAInternal.id), false, 'D5: internal exam never visible to private');

    const colBReg = await fetchVisibleIds(colB.id, 'regular');
    assert.ok(colBReg.includes(papersByKey.uniExcludedForColA.id), 'Col B regular still sees paper excluded for Col A');
    assert.equal(colBReg.includes(papersByKey.colAInternal.id), false, 'Internal exam isolation: Col B cannot see Col A internal');

    // Verify anon security invariant on new batched RPC (ensure public anon can call it only via authorized route/function if granted, or public SSR works)
    const funnelUrls = [
      `${BASE_URL}/institutions/${colA.code}`,
      `${BASE_URL}/institutions/${colA.code}/${offA.code}`,
      `${BASE_URL}/institutions/${colA.code}/${offA.code}/1`,
      `${BASE_URL}/institutions/${colA.code}/${offA.code}/1/${subj1.subject_code}?category=regular`,
      `${BASE_URL}/institutions/${colA.code}/${offA.code}/1/${subj1.subject_code}?category=private`,
    ];
    for (const url of funnelUrls) {
      const res = await fetch(url);
      assert.equal(res.status, 200, `Expected 200 for narrowed SSR route ${url}`);
      const html = await res.text();
      if (url.includes('category=regular')) {
        assert.ok(html.includes(papersByKey.colAInternal.title), 'Col A regular SSR must include internal paper');
        assert.equal(html.includes(papersByKey.uniExcludedForColA.title), false, 'Col A regular SSR must honor D1a exclude');
      }
      if (url.includes('category=private')) {
        assert.ok(html.includes(papersByKey.uniPrivateOnly.title), 'Col A private SSR must include private-only paper');
        assert.equal(html.includes(papersByKey.colAInternal.title), false, 'Col A private SSR must exclude internal paper');
      }
    }
    console.log('  ✓ Batch visibility RPC parity, D1a/D5/internal isolation & all 4 narrowed SSR routes passed.');

    console.log('\n[4/6] Verifying AI Assistant peer visibility uses batched RPC with D1a/internal isolation...');
    const { data: compGrp, error: cgErr } = await serviceClient
      .from('paper_comparison_groups')
      .insert({
        conducting_institution_id: uni.id,
        examination_category_id: semCatId,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subj1.id,
        assessment_type_id: null,
      })
      .select()
      .single();
    if (cgErr) throw cgErr;

    const { data: piRows, error: piErr } = await serviceClient
      .from('paper_intelligence')
      .insert([
        {
          paper_id: papersByKey.uniSharedBoth.id,
          status: 'completed',
          summary: 'TEST_ 10.2 Primary Summary',
        },
        {
          paper_id: papersByKey.uniExcludedForColA.id,
          status: 'completed',
          summary: 'TEST_ 10.2 Excluded Peer Summary',
        },
        {
          paper_id: papersByKey.uniPrivateOnly.id,
          status: 'completed',
          summary: 'TEST_ 10.2 Private Peer Summary',
        },
      ])
      .select('id, paper_id');
    if (piErr) throw piErr;

    const intelIdByPaper = new Map((piRows || []).map((r) => [r.paper_id, r.id]));

    const { error: qErr } = await serviceClient.from('paper_questions').insert([
      {
        paper_intelligence_id: intelIdByPaper.get(papersByKey.uniSharedBoth.id),
        question_number: '1',
        display_order: 1,
        question_text: 'Explain indexing algorithms for primary databases.',
        question_type: 'standard',
      },
      {
        paper_intelligence_id: intelIdByPaper.get(papersByKey.uniExcludedForColA.id),
        question_number: '1',
        display_order: 1,
        question_text: 'Excluded peer indexing question from 2023.',
        question_type: 'standard',
      },
      {
        paper_intelligence_id: intelIdByPaper.get(papersByKey.uniPrivateOnly.id),
        question_number: '1',
        display_order: 1,
        question_text: 'Private peer indexing question from 2022.',
        question_type: 'standard',
      },
    ]);
    if (qErr) throw qErr;

    const astColAReg = await retrieveAssistantEvidence({
      paperId: papersByKey.uniSharedBoth.id,
      question: 'Explain indexing algorithms',
      institutionId: colA.id,
      category: 'regular',
      supabaseClient: serviceClient,
    });
    const astColBReg = await retrieveAssistantEvidence({
      paperId: papersByKey.uniSharedBoth.id,
      question: 'Explain indexing algorithms',
      institutionId: colB.id,
      category: 'regular',
      supabaseClient: serviceClient,
    });
    assert.ok(astColAReg.ready && astColBReg.ready, 'Assistant evidence should be ready');
    const colAPeerYears = (astColAReg.evidence?.comparison_group?.matched_peer_questions || []).map(
      (m) => m.year
    );
    const colBPeerYears = (astColBReg.evidence?.comparison_group?.matched_peer_questions || []).map(
      (m) => m.year
    );
    assert.equal(colAPeerYears.includes(2023), false, 'Col A AI evidence must not leak D1a-excluded 2023 peer');
    assert.equal(colAPeerYears.includes(2022), false, 'Col A regular AI evidence must not leak private-only 2022 peer');
    assert.ok(colBPeerYears.includes(2023), 'Col B AI evidence must still include non-excluded 2023 peer');
    assert.equal(colBPeerYears.includes(2022), false, 'Col B regular AI evidence must not leak private-only 2022 peer');
    console.log('  ✓ Assistant batched peer visibility respected D1a & student_category isolation.');

    console.log('\n[5/6] Verifying Admin Curriculum RPC counts & SSR + >1,000-row admin/list filter...');
    const superEmail = `test_admin_102_${nonce}@example.com`;
    const superPass = `T102_${crypto.randomBytes(10).toString('hex')}!9`;
    const { data: uData, error: uErr } = await serviceClient.auth.admin.createUser({
      email: superEmail,
      password: superPass,
      email_confirm: true,
    });
    if (uErr) throw uErr;
    createdUserIds.push(uData.user.id);
    await serviceClient.from('admin_roles').insert({
      user_id: uData.user.id,
      role: 'super_admin',
      institution_id: null,
      is_active: true,
    });

    const loginRes = await fetch(`${BASE_URL}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: superEmail, password: superPass }),
    });
    assert.equal(loginRes.status, 200);
    const jar = parseSetCookies(loginRes);
    const cookie = `cp_admin_access_token=${jar.get('cp_admin_access_token')}; cp_admin_refresh_token=${jar.get('cp_admin_refresh_token')}`;

    const { data: curCounts, error: ccErr } = await serviceClient.rpc('admin_curriculum_dependency_counts', {
      p_institution_id: null,
    });
    if (ccErr) throw ccErr;
    assert.equal(curCounts.adoptionsByScheme[scheme.id], 3, 'Expected 3 scheme adoptions in RPC');
    assert.equal(curCounts.offeringsByProgram[prog.id], 3, 'Expected 3 offerings by program in RPC');
    assert.equal(curCounts.publishedByScheme[scheme.id], 4, 'Expected 4 published papers in scheme in RPC');
    assert.equal(curCounts.publishedBySchemeSubject[subj1.id], 4, 'Expected 4 published papers on subj1 in RPC');
    assert.equal(curCounts.publishedByAssessmentType[assessType.id], 1, 'Expected 1 published paper on assessType in RPC');
    assert.equal(curCounts.groupsByScheme[scheme.id], 1, 'Expected 1 comparison group in RPC');

    const [curSsr, editSsr] = await Promise.all([
      fetch(`${BASE_URL}/admin/curriculum`, { headers: { Cookie: cookie } }),
      fetch(`${BASE_URL}/admin/edit`, { headers: { Cookie: cookie } }),
    ]);
    assert.equal(curSsr.status, 200, 'GET /admin/curriculum SSR must return 200');
    assert.equal(editSsr.status, 200, 'GET /admin/edit SSR must return 200');

    // Insert 1,020 TEST_ draft papers with 'regular' category (+ dual 'private' on first row) to prove >1000-row filter works without 1000-row cap
    const bulkCount = 1020;
    const bulkRows = [];
    const bulkPaperIds = [];
    for (let i = 0; i < bulkCount; i++) {
      const pid = crypto.randomUUID();
      bulkPaperIds.push(pid);
      createdPaperIds.push(pid);
      bulkRows.push({
        id: pid,
        conducting_institution_id: uni.id,
        examination_category_id: semCatId,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subj1.id,
        examination_session: 'May-Jun 2020',
        examination_year: 2020,
        title: `TEST_ 10.2 CapCheck ${nonce} #${i}`,
        storage_bucket: 'papers',
        storage_path: `question-papers/test-102-${nonce}/cap-${i}.pdf`,
        original_filename: `TEST_102_cap_${nonce}_${i}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: 512,
        checksum_sha256: sha(`cap_${i}`),
        is_published: false,
      });
    }
    for (let offset = 0; offset < bulkRows.length; offset += 500) {
      const { error: bInsErr } = await serviceClient.from('papers').insert(bulkRows.slice(offset, offset + 500));
      if (bInsErr) throw bInsErr;
    }
    const bulkCatRows = bulkPaperIds.map((pid) => ({ paper_id: pid, student_category: 'regular' }));
    bulkCatRows.push({ paper_id: bulkPaperIds[0], student_category: 'private' });
    for (let offset = 0; offset < bulkCatRows.length; offset += 500) {
      const { error: bcInsErr } = await serviceClient
        .from('paper_student_categories')
        .insert(bulkCatRows.slice(offset, offset + 500));
      if (bcInsErr) throw bcInsErr;
    }

    const listRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?institution_id=${uni.id}&student_category=regular&limit=25`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.ok(listJson.total >= 1020, `Expected >1000 rows (no 1000-row cap), got total=${listJson.total}`);

    const dualRes = await fetch(
      `${BASE_URL}/api/papers/admin/list?institution_id=${uni.id}&student_category=regular&q=${encodeURIComponent(`TEST_ 10.2 CapCheck ${nonce} #0`)}&limit=10`,
      { headers: { Cookie: cookie } }
    );
    assert.equal(dualRes.status, 200);
    const dualJson = await dualRes.json();
    const dualPaper = (dualJson.papers || []).find((p) => p.id === bulkPaperIds[0]);
    assert.ok(dualPaper, 'Expected dual-category paper in admin/list');
    assert.equal(dualPaper.student_category_filter, undefined, 'Join filter alias must be stripped');
    const catsReturned = (dualPaper.student_categories || []).map((c) => c.student_category).sort();
    assert.deepEqual(catsReturned, ['private', 'regular'], 'Dual-category list must remain intact under regular filter');

    // Verify anon cannot call service_role-only RPCs
    const { error: anonVisErr } = await anonClient.rpc('filter_visible_papers_for_institution', {
      p_paper_ids: allFiveIds,
      p_institution_id: colA.id,
      p_student_category: 'regular',
    });
    assert.ok(anonVisErr, 'Anon must not be allowed to execute filter_visible_papers_for_institution');
    const { error: anonCurErr } = await anonClient.rpc('admin_curriculum_dependency_counts', {
      p_institution_id: null,
    });
    assert.ok(anonCurErr, 'Anon must not be allowed to execute admin_curriculum_dependency_counts');
    console.log(`  ✓ Curriculum dependency RPC, SSR /admin/curriculum & /admin/edit, anon lockdown, and >1000-row admin/list (total=${listJson.total}) passed!`);

    console.log('\n[6/7] Verifying ISR warm-cache & immediate post-mutation invalidation across paper lifecycle and feature flags...');
    const adminHeaders = {
      Cookie: cookie,
      Origin: BASE_URL,
      'Content-Type': 'application/json',
    };

    // Create a dedicated TEST_ subject via admin API (exercises lib/admin/audit.js invalidation)
    const cacheSubRes = await fetch(`${BASE_URL}/api/admin/subjects`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        academic_scheme_id: scheme.id,
        semester_number: 1,
        subject_code: `T102C-${nonce.slice(-4)}`,
        subject_name: `TEST_ 10.2 Cache Subject ${nonce}`,
        subject_type: 'theory',
        credits: 4,
      }),
    });
    assert.equal(cacheSubRes.status, 201, 'POST /api/admin/subjects must succeed for cache check');
    const cacheSubJson = await cacheSubRes.json();
    const subjCache = cacheSubJson.data;
    assert.ok(subjCache?.id, 'Expected created cache subject id');

    const { data: cachePaper, error: cpErr } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: colB.id,
        examination_category_id: semCatId,
        assessment_type_id: null,
        academic_program_id: prog.id,
        academic_scheme_id: scheme.id,
        semester_id: sem1.id,
        scheme_subject_id: subjCache.id,
        examination_session: 'May-Jun 2025',
        examination_year: 2025,
        title: `TEST_ 10.2 Cache Lifecycle Paper ${nonce}`,
        storage_bucket: 'papers',
        storage_path: `question-papers/test-102-${nonce}/cache-lifecycle.pdf`,
        original_filename: `TEST_102_cache_${nonce}.pdf`,
        mime_type: 'application/pdf',
        file_size_bytes: 1024,
        checksum_sha256: sha('cache_lifecycle'),
        is_published: false,
        published_at: null,
      })
      .select()
      .single();
    if (cpErr) throw cpErr;
    createdPaperIds.push(cachePaper.id);

    const { error: cpCatErr } = await serviceClient
      .from('paper_student_categories')
      .insert([{ paper_id: cachePaper.id, student_category: 'regular' }]);
    if (cpCatErr) throw cpCatErr;

    const colBSemUrl = `${BASE_URL}/institutions/${colB.code}/${offB.code}/1`;
    const colBInstUrl = `${BASE_URL}/institutions/${colB.code}`;
    const colBCacheSubjUrl = `${BASE_URL}/institutions/${colB.code}/${offB.code}/1/${subjCache.subject_code}`;

    // Warm ISR ancestor routes before mutations
    const warmSemHtml1 = await (await fetch(colBSemUrl)).text();
    const warmSemHtml2 = await (await fetch(colBSemUrl)).text();
    assert.ok(warmSemHtml1.includes(subjCache.subject_name), 'Warm semester SSR should render new subject');
    assert.ok(warmSemHtml2.includes('across 1 subject'), 'Warm semester SSR should initially show 1 eligible subject');
    await fetch(colBInstUrl);
    await fetch(`${BASE_URL}/institutions/${uni.code}/colleges`);

    // 1. POST /api/papers/publish -> immediate freshness
    const pubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ paper_id: cachePaper.id }),
    });
    assert.equal(pubRes.status, 200, 'POST /api/papers/publish must succeed');
    const afterPubHtml = await (await fetch(colBSemUrl)).text();
    assert.ok(afterPubHtml.includes('across 2 subjects'), 'Semester ISR route must immediately reflect 2 eligible subjects after publish');

    // 2. POST /api/papers/eligibility -> immediate freshness on [subject] & ancestor
    const eligBothRes = await fetch(`${BASE_URL}/api/papers/eligibility`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ paper_id: cachePaper.id, student_categories: ['regular', 'private'] }),
    });
    assert.equal(eligBothRes.status, 200, 'POST /api/papers/eligibility (regular+private) must succeed');
    const afterEligBothHtml = await (await fetch(colBCacheSubjUrl)).text();
    const afterEligBothPrivHtml = await (await fetch(`${colBCacheSubjUrl}?category=private`)).text();
    assert.ok(
      !afterEligBothHtml.includes('(Private student category)') && !afterEligBothPrivHtml.includes('No Private papers are listed'),
      'Subject page must immediately reflect updated regular+private eligibility'
    );

    const eligPrivRes = await fetch(`${BASE_URL}/api/papers/eligibility`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ paper_id: cachePaper.id, student_categories: ['private'] }),
    });
    assert.equal(eligPrivRes.status, 200, 'POST /api/papers/eligibility (private-only) must succeed');
    const afterEligPrivHtml = await (await fetch(colBCacheSubjUrl)).text();
    assert.ok(
      afterEligPrivHtml.includes('(Private student category)') && afterEligPrivHtml.includes('Private-category'),
      'Subject page must immediately reflect private-only eligibility'
    );

    // 3. POST & DELETE /api/papers/visibility -> immediate freshness
    await fetch(colBSemUrl); // warm before exclude
    const visSetRes = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        paper_id: cachePaper.id,
        institution_id: colB.id,
        decision: 'exclude',
        reason: 'TEST_ cache invalidation check',
      }),
    });
    assert.equal(visSetRes.status, 200, 'POST /api/papers/visibility must succeed');
    const afterVisSetHtml = await (await fetch(colBSemUrl)).text();
    assert.ok(afterVisSetHtml.includes('across 1 subject'), 'Semester ISR route must immediately exclude overridden paper');

    const visDelRes = await fetch(`${BASE_URL}/api/papers/visibility`, {
      method: 'DELETE',
      headers: adminHeaders,
      body: JSON.stringify({ paper_id: cachePaper.id, institution_id: colB.id }),
    });
    assert.equal(visDelRes.status, 200, 'DELETE /api/papers/visibility must succeed');
    const afterVisDelHtml = await (await fetch(colBSemUrl)).text();
    assert.ok(afterVisDelHtml.includes('across 2 subjects'), 'Semester ISR route must immediately restore paper after override removal');

    // 4. POST /api/papers/unpublish -> immediate freshness
    const unpubRes = await fetch(`${BASE_URL}/api/papers/unpublish`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ paper_id: cachePaper.id }),
    });
    assert.equal(unpubRes.status, 200, 'POST /api/papers/unpublish must succeed');
    const afterUnpubHtml = await (await fetch(colBSemUrl)).text();
    assert.ok(afterUnpubHtml.includes('across 1 subject'), 'Semester ISR route must immediately drop unpublished paper');

    // 5. Re-publish then DELETE /api/papers/delete -> immediate freshness
    const repubRes = await fetch(`${BASE_URL}/api/papers/publish`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ paper_id: cachePaper.id }),
    });
    assert.equal(repubRes.status, 200, 'Re-publish before delete must succeed');
    const warmBeforeDelHtml = await (await fetch(colBSemUrl)).text();
    assert.ok(warmBeforeDelHtml.includes('across 2 subjects'), 'Warm semester SSR should show 2 subjects before delete');

    const delRes = await fetch(`${BASE_URL}/api/papers/delete`, {
      method: 'DELETE',
      headers: adminHeaders,
      body: JSON.stringify({
        paper_id: cachePaper.id,
        confirm: true,
        confirm_name: cachePaper.title,
      }),
    });
    assert.equal(delRes.status, 200, 'DELETE /api/papers/delete must succeed');
    const afterDelHtml = await (await fetch(colBSemUrl)).text();
    assert.ok(afterDelHtml.includes('across 1 subject'), 'Semester ISR route must immediately reflect deleted paper');

    // 6. PATCH /api/admin/feature-flags -> immediate freshness + restore original flag in finally
    const flagsGetRes = await fetch(`${BASE_URL}/api/admin/feature-flags`, {
      headers: { Cookie: cookie },
    });
    assert.equal(flagsGetRes.status, 200, 'GET /api/admin/feature-flags must succeed');
    const flagsJson = await flagsGetRes.json();
    const originalPrevFlag = Boolean(flagsJson.flags?.previous_year_papers);
    try {
      const warmInstBeforeFlagHtml = await (await fetch(colBInstUrl)).text();
      if (originalPrevFlag) {
        assert.equal(
          /<meta name="robots" content="[^"]*noindex/.test(warmInstBeforeFlagHtml),
          false,
          'Warm institution page must initially be indexable when flag is true'
        );
      }

      const flagOffRes = await fetch(`${BASE_URL}/api/admin/feature-flags`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ key: 'previous_year_papers', enabled: false }),
      });
      assert.equal(flagOffRes.status, 200, 'PATCH /api/admin/feature-flags (false) must succeed');
      const instFlagOffHtml = await (await fetch(colBInstUrl)).text();
      assert.ok(
        /<meta name="robots" content="[^"]*noindex/.test(instFlagOffHtml),
        'Institution ISR route must immediately render noindex when flag is disabled'
      );
    } finally {
      const restoreFlagRes = await fetch(`${BASE_URL}/api/admin/feature-flags`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ key: 'previous_year_papers', enabled: originalPrevFlag }),
      });
      assert.equal(restoreFlagRes.status, 200, 'Restoring previous_year_papers flag must succeed');
      if (originalPrevFlag) {
        const instRestoredHtml = await (await fetch(colBInstUrl)).text();
        assert.equal(
          /<meta name="robots" content="[^"]*noindex/.test(instRestoredHtml),
          false,
          'Institution ISR route must immediately restore indexability when flag is re-enabled'
        );
      }
    }
    console.log('  ✓ Warm-cache & post-mutation invalidation passed across publish, eligibility, visibility, unpublish, delete, and feature-flags.');

    console.log('\n[7/7] Cleaning up TEST_ fixtures & verifying real data guard...');
  } finally {
    if (server) server.kill('SIGTERM');
    // Delete created papers in 200-row chunks first so PostgREST URL length never overflows on 1000+ rows
    for (let offset = 0; offset < createdPaperIds.length; offset += 200) {
      const chunk = createdPaperIds.slice(offset, offset + 200);
      await serviceClient.from('paper_institution_visibility').delete().in('paper_id', chunk);
      await serviceClient.from('paper_intelligence').delete().in('paper_id', chunk);
      await serviceClient.from('paper_student_categories').delete().in('paper_id', chunk);
      await serviceClient.from('papers').delete().in('id', chunk);
    }
    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      programIds: createdProgramIds,
      schemeIds: createdSchemeIds,
      paperIds: [],
      userIds: createdUserIds,
      discoverByTestPrefixes: false,
    });
    await assertRealDataUnchanged(serviceClient, __realDataSnapshot);
  }

  console.log('\n====================================================');
  console.log('ALL TASK 10.2 VERIFICATION TESTS PASSED!');
  console.log('====================================================');
}

run().catch((err) => {
  console.error('\nTASK 10.2 SUITE FAILED:', err);
  process.exit(1);
});
