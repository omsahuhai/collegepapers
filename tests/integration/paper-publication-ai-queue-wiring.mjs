import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { assertSafeToRunTests, captureRealDataSnapshot, assertRealDataUnchanged } from '../../scripts/lib/real-data-guards.mjs';

if (!assertDevEnv()) {
  process.exit(1);
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const AI_WORKER_SECRET = process.env.AI_WORKER_SECRET;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_ANON_KEY || !AI_WORKER_SECRET) {
  throw new Error('Missing required dev environment variables.');
}

const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await sleep(300);
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

function startNextServer(port, extraEnv = {}) {
  const proc = spawn('./node_modules/.bin/next', ['start', '-p', String(port)], {
    stdio: 'pipe',
    env: { ...process.env, PORT: String(port), ...extraEnv },
  });
  proc.stderr.on('data', (d) => {
    const line = d.toString().trim();
    if (line) console.error(`[next:${port} stderr]`, line);
  });
  return proc;
}

async function run() {
  const nonce = Date.now();
  const portA = 3017;
  const portB = 3018;
  let serverA = null;
  let serverB = null;

  const createdUserIds = [];
  let instId = null;
  let progId = null;
  let schemeId = null;
  let semId = null;
  let subjId = null;
  let assessId = null;
  const createdPaperIds = [];

  await assertSafeToRunTests(serviceClient);

  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    console.log('1) Creating synthetic TEST_ fixtures on dev inwwoxirmmmhtjpdeflm...');
    const { data: cats, error: catErr } = await serviceClient
      .from('examination_categories')
      .select('id, category_code');
    if (catErr) throw catErr;

    const semCat = cats.find((c) => c.category_code === 'semester_exam');
    const intCat = cats.find((c) => c.category_code === 'internal_exams');
    assert.ok(semCat && intCat, 'Expected both semester_exam and internal_exams seed rows');

    const { data: inst, error: instErr } = await serviceClient
      .from('institutions')
      .insert({
        name: `TEST_7_3_Inst_${nonce}`,
        code: `test-73-inst-${nonce}`,
        institution_type: 'university',
        is_active: true,
      })
      .select()
      .single();
    if (instErr) throw instErr;
    instId = inst.id;

    const { data: prog, error: progErr } = await serviceClient
      .from('academic_programs')
      .insert({
        name: `TEST_7_3_Prog_${nonce}`,
        code: `test-73-prog-${nonce}`,
        degree_level: 'undergraduate',
        is_active: true,
      })
      .select()
      .single();
    if (progErr) throw progErr;
    progId = prog.id;

    const { data: scheme, error: schemeErr } = await serviceClient
      .from('academic_schemes')
      .insert({
        academic_program_id: progId,
        authority_institution_id: instId,
        name: `TEST_7_3_Scheme_${nonce}`,
        code: `test-73-sch-${nonce}`,
        effective_batch_start: 2025,
        is_active: true,
      })
      .select()
      .single();
    if (schemeErr) throw schemeErr;
    schemeId = scheme.id;

    const { data: sem, error: semErr } = await serviceClient
      .from('semesters')
      .insert({
        academic_scheme_id: schemeId,
        semester_number: 1,
        name: 'Semester 1',
        display_order: 1,
      })
      .select()
      .single();
    if (semErr) throw semErr;
    semId = sem.id;

    const { data: subj, error: subjErr } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: schemeId,
        semester_id: semId,
        subject_code: `TEST73-${nonce}`,
        subject_name: `TEST_7_3_Subject_${nonce}`,
        is_active: true,
      })
      .select()
      .single();
    if (subjErr) throw subjErr;
    subjId = subj.id;

    const { data: assess, error: assessErr } = await serviceClient
      .from('assessment_types')
      .insert({
        examination_category_id: intCat.id,
        institution_id: instId,
        code: `test-73-cia-${nonce}`,
        name: `TEST_7_3_CIA_${nonce}`,
        display_order: 1,
        is_active: true,
      })
      .select()
      .single();
    if (assessErr) throw assessErr;
    assessId = assess.id;

    // Create temporary super_admin user
    const email = `test_7_3_admin_${nonce}@example.com`;
    const password = `TestPass_${crypto.randomBytes(12).toString('hex')}!`;
    const { data: createdUser, error: userErr } = await serviceClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (userErr) throw userErr;
    createdUserIds.push(createdUser.user.id);

    const { error: roleErr } = await serviceClient.from('admin_roles').insert({
      user_id: createdUser.user.id,
      role: 'super_admin',
    });
    if (roleErr) throw roleErr;

    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email,
      password,
    });
    if (signInErr) throw signInErr;
    const adminToken = signInData.session.access_token;

    // Insert 2 finalized, unpublished synthetic papers: one semester_exam, one internal_exams
    const checksumSem = crypto.createHash('sha256').update(`sem-${nonce}`).digest('hex');
    const checksumInt = crypto.createHash('sha256').update(`int-${nonce}`).digest('hex');

    const { data: semPaper, error: semPaperErr } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instId,
        examination_category_id: semCat.id,
        paper_variant: 'main',
        academic_program_id: progId,
        academic_scheme_id: schemeId,
        semester_id: semId,
        scheme_subject_id: subjId,
        examination_session: 'May-June',
        examination_year: 2025,
        original_filename: `TEST_7_3_sem_${nonce}.pdf`,
        storage_path: `question-papers/${inst.code}/sem-${nonce}.pdf`,
        checksum_sha256: checksumSem,
        file_size_bytes: 1024,
        is_published: false,
      })
      .select()
      .single();
    if (semPaperErr) throw semPaperErr;
    createdPaperIds.push(semPaper.id);

    const { data: intPaper, error: intPaperErr } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instId,
        examination_category_id: intCat.id,
        paper_variant: 'main',
        assessment_type_id: assessId,
        academic_program_id: progId,
        academic_scheme_id: schemeId,
        semester_id: semId,
        scheme_subject_id: subjId,
        examination_session: 'Oct-Nov',
        examination_year: 2025,
        original_filename: `TEST_7_3_int_${nonce}.pdf`,
        storage_path: `question-papers/${inst.code}/int-${nonce}.pdf`,
        checksum_sha256: checksumInt,
        file_size_bytes: 1024,
        is_published: false,
      })
      .select()
      .single();
    if (intPaperErr) throw intPaperErr;
    createdPaperIds.push(intPaper.id);

    for (const pid of createdPaperIds) {
      const { error: pscErr } = await serviceClient.from('paper_student_categories').insert({
        paper_id: pid,
        student_category: 'regular',
      });
      if (pscErr) throw pscErr;
    }

    console.log('2) Starting local Next.js server for publish/unpublish wiring test...');
    serverA = startNextServer(portA);
    await waitForServer(`http://127.0.0.1:${portA}/`);

    // 2a. Publish semester_exam paper -> 1 pending job created
    const pubSemRes = await fetch(`http://127.0.0.1:${portA}/api/papers/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: semPaper.id }),
    });
    const pubSemBody = await pubSemRes.json();
    console.log('Publish semester_exam HTTP:', pubSemRes.status, 'ai_job:', JSON.stringify(pubSemBody.ai_job));
    assert.equal(pubSemRes.status, 200);
    assert.equal(pubSemBody.ai_job?.enqueued, true);
    assert.equal(pubSemBody.ai_job?.status, 'pending');

    // 2b. Publish internal_exams paper -> 1 pending job created (no category filtering)
    const pubIntRes = await fetch(`http://127.0.0.1:${portA}/api/papers/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: intPaper.id }),
    });
    const pubIntBody = await pubIntRes.json();
    console.log('Publish internal_exams HTTP:', pubIntRes.status, 'ai_job:', JSON.stringify(pubIntBody.ai_job));
    assert.equal(pubIntRes.status, 200);
    assert.equal(pubIntBody.ai_job?.enqueued, true);
    assert.equal(pubIntBody.ai_job?.status, 'pending');

    // 2c. Idempotency check: re-calling enqueue while active returns already_active, no duplicate job
    const { data: dupEnq, error: dupErr } = await serviceClient.rpc('enqueue_paper_processing_job', {
      p_paper_id: semPaper.id,
      p_force: false,
    });
    if (dupErr) throw dupErr;
    console.log('Duplicate enqueue RPC while active:', JSON.stringify(dupEnq));
    assert.equal(dupEnq.enqueued, false);
    assert.equal(dupEnq.status, 'already_active');

    const { data: semJobsBefore, error: semJobsErr } = await serviceClient
      .from('paper_processing_jobs')
      .select('id, status, attempt_count')
      .eq('paper_id', semPaper.id);
    if (semJobsErr) throw semJobsErr;
    assert.equal(semJobsBefore.length, 1);
    assert.equal(semJobsBefore[0].status, 'pending');
    assert.equal(semJobsBefore[0].attempt_count, 0);

    // 3. Test Bug Fix 1 HTTP pre-claim guard on worker route when GEMINI_AI_MODEL is missing
    console.log('3) Testing worker route with missing GEMINI_AI_MODEL -> 503 and 0 attempt_count...');
    serverB = startNextServer(portB, { GEMINI_AI_MODEL: '' });
    await waitForServer(`http://127.0.0.1:${portB}/`);

    const workerMissingRes = await fetch(`http://127.0.0.1:${portB}/api/internal/ai/process-jobs`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${AI_WORKER_SECRET}`,
      },
    });
    const workerMissingBody = await workerMissingRes.json();
    console.log('Worker missing-config HTTP:', workerMissingRes.status, JSON.stringify(workerMissingBody));
    assert.equal(workerMissingRes.status, 503);
    assert.equal(workerMissingBody.code, 'MISSING_MODEL_CONFIG');
    assert.equal(workerMissingBody.claimed, false);

    const { data: semJobsAfter503 } = await serviceClient
      .from('paper_processing_jobs')
      .select('id, status, attempt_count')
      .eq('paper_id', semPaper.id);
    assert.equal(semJobsAfter503.length, 1);
    assert.equal(semJobsAfter503[0].status, 'pending');
    assert.equal(semJobsAfter503[0].attempt_count, 0);

    // 4. Unpublish semester_exam paper -> cancels active job
    const unpubSemRes = await fetch(`http://127.0.0.1:${portA}/api/papers/unpublish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: semPaper.id }),
    });
    const unpubSemBody = await unpubSemRes.json();
    console.log(
      'Unpublish semester_exam HTTP:',
      unpubSemRes.status,
      'cancellation:',
      JSON.stringify(unpubSemBody.ai_job_cancellation)
    );
    assert.equal(unpubSemRes.status, 200);
    assert.equal(unpubSemBody.ai_job_cancellation?.cancelled_count, 1);

    const { data: semJobsAfterUnpub } = await serviceClient
      .from('paper_processing_jobs')
      .select('id, status')
      .eq('paper_id', semPaper.id);
    assert.equal(semJobsAfterUnpub[0].status, 'cancelled');

    // 5. Idempotency after completed paper_intelligence: simulate completed intelligence + republish -> no new job
    const { error: intelSeedErr } = await serviceClient.from('paper_intelligence').insert({
      paper_id: semPaper.id,
      status: 'completed',
      source_checksum: checksumSem,
      summary: { overview: 'TEST_ summary' },
    });
    if (intelSeedErr) throw intelSeedErr;

    const repubSemRes = await fetch(`http://127.0.0.1:${portA}/api/papers/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: semPaper.id }),
    });
    const repubSemBody = await repubSemRes.json();
    console.log(
      'Re-publish with completed checksum HTTP:',
      repubSemRes.status,
      'ai_job:',
      JSON.stringify(repubSemBody.ai_job)
    );
    assert.equal(repubSemRes.status, 200);
    assert.equal(repubSemBody.ai_job?.enqueued, false);
    assert.equal(repubSemBody.ai_job?.status, 'already_completed');

    // Also unpublish internal_exams paper so its active job cancels cleanly too
    const unpubIntRes = await fetch(`http://127.0.0.1:${portA}/api/papers/unpublish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ paper_id: intPaper.id }),
    });
    const unpubIntBody = await unpubIntRes.json();
    console.log(
      'Unpublish internal_exams HTTP:',
      unpubIntRes.status,
      'cancellation:',
      JSON.stringify(unpubIntBody.ai_job_cancellation)
    );
    assert.equal(unpubIntRes.status, 200);
    assert.equal(unpubIntBody.ai_job_cancellation?.cancelled_count, 1);

    console.log('ALL TASK 7.3 PUBLISH/UNPUBLISH WIRING TESTS PASSED!');
  } finally {
    if (serverA) serverA.kill('SIGTERM');
    if (serverB) serverB.kill('SIGTERM');

    if (createdPaperIds.length > 0) {
      await serviceClient.from('paper_processing_jobs').delete().in('paper_id', createdPaperIds);
      await serviceClient.from('paper_intelligence').delete().in('paper_id', createdPaperIds);
      await serviceClient.from('paper_student_categories').delete().in('paper_id', createdPaperIds);
      await serviceClient.from('papers').delete().in('id', createdPaperIds);
    }
    if (assessId) await serviceClient.from('assessment_types').delete().eq('id', assessId);
    if (subjId) await serviceClient.from('scheme_subjects').delete().eq('id', subjId);
    if (semId) await serviceClient.from('semesters').delete().eq('id', semId);
    if (schemeId) await serviceClient.from('academic_schemes').delete().eq('id', schemeId);
    if (progId) await serviceClient.from('academic_programs').delete().eq('id', progId);
    if (createdUserIds.length > 0) {
      await serviceClient.from('admin_roles').delete().in('user_id', createdUserIds);
      for (const uid of createdUserIds) {
        await serviceClient.auth.admin.deleteUser(uid);
      }
    }
    if (instId) await serviceClient.from('institutions').delete().eq('id', instId);
  
      await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'paper-publication-ai-queue-wiring.mjs');
    }
}

run().catch((err) => {
  console.error('Task 7.3 wiring test failed:', err);
  process.exit(1);
});
