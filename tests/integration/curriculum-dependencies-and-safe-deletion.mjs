import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from '../../scripts/assert-dev-env.mjs';
import { cleanupVerifiedTestFixtures } from '../../scripts/lib/safe-test-cleanup.mjs';
import {
  assertRealDataUnchanged,
  assertSafeToRunTests,
  captureRealDataSnapshot,
} from '../../scripts/lib/real-data-guards.mjs';
import { runGroupAnalysis } from '../../lib/ai/historian.js';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));
if (!assertDevEnv()) process.exit(1);

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const serviceClient = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function startServer(port) {
  const proc = spawn('npx', ['next', 'start', '-p', String(port)], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/admin/login`);
      if (res.status === 200) return { proc, baseUrl };
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill('SIGTERM');
  throw new Error(`Next server failed on port ${port}`);
}

async function loginAdminCookie(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

async function run() {
  const nonce = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const createdInstitutionIds = [];
  const createdProgramIds = [];
  const createdSchemeIds = [];
  const createdPaperIds = [];
  const createdStoragePaths = [];
  const createdUserIds = [];
  let server = null;

  await assertSafeToRunTests(serviceClient);
  const __realDataSnapshot = await captureRealDataSnapshot(serviceClient);

  try {
    const started = await startServer(3033);
    server = started.proc;
    const baseUrl = started.baseUrl;

    const pass = `Test810_${crypto.randomBytes(8).toString('hex')}!9`;
    const superEmail = `test_810_super_${nonce}@example.com`;
    const instAEmail = `test_810_insta_${nonce}@example.com`;

    const { data: instA } = await serviceClient
      .from('institutions')
      .insert({ code: `test-810-a-${nonce}`, name: `TEST_InstA_${nonce}`, institution_type: 'university' })
      .select()
      .single();
    createdInstitutionIds.push(instA.id);

    const { data: instB } = await serviceClient
      .from('institutions')
      .insert({ code: `test-810-b-${nonce}`, name: `TEST_InstB_${nonce}`, institution_type: 'university' })
      .select()
      .single();
    createdInstitutionIds.push(instB.id);

    for (const [email, role, instId] of [
      [superEmail, 'super_admin', null],
      [instAEmail, 'institution_admin', instA.id],
    ]) {
      const { data: u } = await serviceClient.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        user_metadata: { must_change_password: false },
      });
      createdUserIds.push(u.user.id);
      await serviceClient.from('admin_roles').insert({
        user_id: u.user.id,
        role,
        institution_id: instId,
        is_active: true,
      });
    }

    const superCookie = await loginAdminCookie(baseUrl, superEmail, pass);
    const instACookie = await loginAdminCookie(baseUrl, instAEmail, pass);

    // 1. DEPENDENCY-BLOCK PROOF & SAFE DELETE + AUDIT BEFORE-STATE SNAPSHOT + DEACTIVATE/REACTIVATE
    console.log('\n[1/4] Verifying dependency-blocked delete -> cascade clear -> delete -> deactivate/reactivate...');
    const { data: prog } = await serviceClient
      .from('academic_programs')
      .insert({ code: `test-p810-${nonce}`, name: `TEST_Prog810_${nonce}` })
      .select()
      .single();
    createdProgramIds.push(prog.id);

    const { data: sch } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: `test-s810-${nonce}`,
        name: `TEST_Sch810_${nonce}`,
        authority_institution_id: instA.id,
        academic_program_id: prog.id,
        effective_batch_start: 2025,
      })
      .select()
      .single();
    createdSchemeIds.push(sch.id);

    const { data: sem } = await serviceClient
      .from('semesters')
      .insert({ academic_scheme_id: sch.id, semester_number: 1, name: 'Semester 1', display_order: 1 })
      .select()
      .single();

    const { data: subj } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: sch.id,
        semester_id: sem.id,
        subject_code: `T810-${nonce}`,
        subject_name: `TEST_Subj810_${nonce}`,
      })
      .select()
      .single();

    // Attempt delete on program WITH dependents -> 409 with exact counts
    const blockedProgDel = await fetch(`${baseUrl}/api/admin/programs`, {
      method: 'DELETE',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: prog.id, confirm_name: prog.name }),
    });
    const blockedProgJson = await blockedProgDel.json();
    assert.equal(blockedProgDel.status, 409);
    assert.equal(blockedProgJson.dependencies.schemes, 1);
    console.log('  ✓ Dependency block raw response:', JSON.stringify(blockedProgJson));

    // Role scoping: instA admin cannot delete global program or instB assessment type
    const instDelProgRes = await fetch(`${baseUrl}/api/admin/programs`, {
      method: 'DELETE',
      headers: { Cookie: instACookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: prog.id, confirm_name: prog.name }),
    });
    assert.equal(instDelProgRes.status, 403);

    // Typed-name mismatch -> 400
    const badNameSubjDel = await fetch(`${baseUrl}/api/admin/subjects`, {
      method: 'DELETE',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: subj.id, confirm_name: 'WRONG' }),
    });
    assert.equal(badNameSubjDel.status, 400);

    // Deactivate + reactivate round trip on scheme_subject
    const deactRes = await fetch(`${baseUrl}/api/admin/subjects`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: subj.id, is_active: false }),
    });
    assert.equal(deactRes.status, 200);
    assert.equal((await deactRes.json()).data.is_active, false);

    const reactRes = await fetch(`${baseUrl}/api/admin/subjects`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: subj.id, is_active: true }),
    });
    assert.equal(reactRes.status, 200);
    assert.equal((await reactRes.json()).data.is_active, true);
    console.log('  ✓ Deactivate + Reactivate round trip verified.');

    // Safe hard delete in leaf-to-root order: subject -> semester -> scheme -> program
    for (const [ep, id, name] of [
      ['/api/admin/subjects', subj.id, subj.subject_name],
      ['/api/admin/semesters', sem.id, sem.name],
      ['/api/admin/schemes', sch.id, sch.name],
      ['/api/admin/programs', prog.id, prog.name],
    ]) {
      const delRes = await fetch(`${baseUrl}${ep}`, {
        method: 'DELETE',
        headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, confirm_name: name }),
      });
      assert.equal(delRes.status, 200, `Expected 200 deleting ${ep}`);
    }

    const { data: progAudit } = await serviceClient
      .from('audit_logs')
      .select('action, before_data, after_data')
      .eq('entity_id', prog.id)
      .eq('action', 'PROGRAM_DELETED')
      .maybeSingle();
    assert.ok(progAudit?.before_data?.code === prog.code);
    assert.equal(progAudit.after_data, null);
    console.log('  ✓ Safe leaf-to-root delete + full beforeData audit snapshot verified.');

    // 2. PROCESSED PAPER DELETE + GROUP RECOMPUTE + UNPUBLISH RECOMPUTE PROOF
    console.log('[2/4] Verifying multi-paper processed delete & unpublish group_analytics recompute...');
    const { data: examCat } = await serviceClient
      .from('examination_categories')
      .select('id')
      .eq('category_code', 'semester_exam')
      .single();

    const { data: p2 } = await serviceClient
      .from('academic_programs')
      .insert({ code: `test-grp-${nonce}`, name: `TEST_GrpProg_${nonce}` })
      .select()
      .single();
    createdProgramIds.push(p2.id);

    const { data: s2 } = await serviceClient
      .from('academic_schemes')
      .insert({
        code: `test-grpsch-${nonce}`,
        name: `TEST_GrpSch_${nonce}`,
        authority_institution_id: instA.id,
        academic_program_id: p2.id,
        effective_batch_start: 2024,
      })
      .select()
      .single();
    createdSchemeIds.push(s2.id);

    const { data: sem2 } = await serviceClient
      .from('semesters')
      .insert({ academic_scheme_id: s2.id, semester_number: 1, name: 'Semester 1', display_order: 1 })
      .select()
      .single();

    const { data: subj2 } = await serviceClient
      .from('scheme_subjects')
      .insert({
        academic_scheme_id: s2.id,
        semester_id: sem2.id,
        subject_code: `GRP-${nonce}`,
        subject_name: `TEST_GrpSubj_${nonce}`,
      })
      .select()
      .single();

    const { data: off2 } = await serviceClient
      .from('institution_course_offerings')
      .insert({
        institution_id: instA.id,
        academic_program_id: p2.id,
        awarding_institution_id: instA.id,
        examination_authority_id: instA.id,
        code: p2.code,
        display_name: p2.name,
      })
      .select()
      .single();

    // Verify offering deactivation & reactivation via PATCH /api/admin/offerings (without touching PRSU's real offering)
    const offDeactRes = await fetch(`${baseUrl}/api/admin/offerings`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: off2.id, is_active: false }),
    });
    assert.equal(offDeactRes.status, 200);
    assert.equal((await offDeactRes.json()).data.is_active, false);

    const offReactRes = await fetch(`${baseUrl}/api/admin/offerings`, {
      method: 'PATCH',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: off2.id, is_active: true }),
    });
    assert.equal(offReactRes.status, 200);
    assert.equal((await offReactRes.json()).data.is_active, true);

    await serviceClient.from('offering_scheme_adoptions').insert({
      institution_course_offering_id: off2.id,
      academic_scheme_id: s2.id,
      batch_start: 2024,
      is_current: true,
    });

    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const storagePath1 = `question-papers/${instA.code}/${p2.code}/${s2.code}/semester-1/grp/2024.pdf`;
    const storagePath2 = `question-papers/${instA.code}/${p2.code}/${s2.code}/semester-1/grp/2025.pdf`;
    createdStoragePaths.push(storagePath1, storagePath2);

    await serviceClient.storage.from('papers').upload(storagePath1, pdfBytes, { contentType: 'application/pdf' });
    await serviceClient.storage.from('papers').upload(storagePath2, pdfBytes, { contentType: 'application/pdf' });

    const { data: paper1 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: examCat.id,
        paper_variant: 'main',
        academic_program_id: p2.id,
        academic_scheme_id: s2.id,
        semester_id: sem2.id,
        scheme_subject_id: subj2.id,
        examination_session: 'Nov 2024',
        examination_year: 2024,
        original_filename: `TEST_p1_${nonce}.pdf`,
        storage_path: storagePath1,
        file_size_bytes: pdfBytes.length,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    const { data: paper2 } = await serviceClient
      .from('papers')
      .insert({
        conducting_institution_id: instA.id,
        examination_category_id: examCat.id,
        paper_variant: 'main',
        academic_program_id: p2.id,
        academic_scheme_id: s2.id,
        semester_id: sem2.id,
        scheme_subject_id: subj2.id,
        examination_session: 'Nov 2025',
        examination_year: 2025,
        original_filename: `TEST_p2_${nonce}.pdf`,
        storage_path: storagePath2,
        file_size_bytes: pdfBytes.length,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .select()
      .single();
    createdPaperIds.push(paper1.id, paper2.id);

    const { data: intel1 } = await serviceClient
      .from('paper_intelligence')
      .insert({ paper_id: paper1.id, status: 'completed', summary: { overview: 'p1' } })
      .select()
      .single();
    const { data: intel2 } = await serviceClient
      .from('paper_intelligence')
      .insert({ paper_id: paper2.id, status: 'completed', summary: { overview: 'p2' } })
      .select()
      .single();

    await serviceClient.from('paper_questions').insert([
      {
        paper_intelligence_id: intel1.id,
        question_number: '1',
        question_text: 'Explain binary heap insertion unique marker 2024.',
        normalized_text: 'explain binary heap insertion unique marker 2024',
        marks: 10,
        topic_tags: ['HeapOnly2024'],
      },
      {
        paper_intelligence_id: intel2.id,
        question_number: '1',
        question_text: 'Explain red black tree balancing 2025.',
        normalized_text: 'explain red black tree balancing 2025',
        marks: 10,
        topic_tags: ['RBTree2025'],
      },
    ]);

    const { data: groupId } = await serviceClient.rpc('resolve_paper_comparison_group', {
      p_conducting_institution_id: instA.id,
      p_examination_category_id: examCat.id,
      p_academic_program_id: p2.id,
      p_academic_scheme_id: s2.id,
      p_semester_id: sem2.id,
      p_scheme_subject_id: subj2.id,
      p_offering_local_subject_id: null,
      p_assessment_type_id: null,
    });

    // Helper to execute pending group_analysis job cleanly for that TEST_ group
    async function runPendingGroupJob(targetGroupId) {
      const workerId = crypto.randomUUID();
      const { data: claimed } = await serviceClient.rpc('claim_next_paper_processing_job', {
        p_worker_run_id: workerId,
        p_lease_seconds: 300,
        p_job_type: 'group_analysis',
      });
      assert.equal(claimed.target_comparison_group_id, targetGroupId);
      const analysis = await runGroupAnalysis({ comparisonGroupId: targetGroupId, supabaseClient: serviceClient });
      const { error: compErr } = await serviceClient.rpc('complete_group_analysis_job', {
        p_job_id: claimed.job_id,
        p_worker_run_id: workerId,
        p_cluster_assignments: analysis.p_cluster_assignments,
        p_analytics: analysis.p_analytics,
      });
      if (compErr) throw compErr;
    }

    await serviceClient.rpc('enqueue_group_analysis_job', { p_comparison_group_id: groupId, p_force: true });
    await runPendingGroupJob(groupId);

    const { data: beforeClusters } = await serviceClient
      .from('question_clusters')
      .select('id, representative_question_text')
      .eq('comparison_group_id', groupId);
    assert.equal(beforeClusters.length, 2, 'Should have 2 distinct clusters initially');

    // Unpublish paper1 -> forces group_analysis recompute!
    const unpubRes = await fetch(`${baseUrl}/api/papers/unpublish`, {
      method: 'POST',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ paper_id: paper1.id }),
    });
    const unpubJson = await unpubRes.json();
    assert.equal(unpubRes.status, 200);
    assert.equal(unpubJson.group_recompute?.enqueued, true);
    await runPendingGroupJob(groupId);

    const { data: afterUnpubClusters } = await serviceClient
      .from('question_clusters')
      .select('id, representative_question_text')
      .eq('comparison_group_id', groupId);
    assert.equal(afterUnpubClusters.length, 1, 'After unpublish recompute, only paper2 cluster remains');

    // Re-publish paper1 cleanly, recompute back to 2, then hard-delete processed paper1!
    await serviceClient.from('papers').update({ is_published: true, published_at: new Date().toISOString() }).eq('id', paper1.id);
    await serviceClient.rpc('enqueue_group_analysis_job', { p_comparison_group_id: groupId, p_force: true });
    await runPendingGroupJob(groupId);

    const delProcessedRes = await fetch(`${baseUrl}/api/papers/delete`, {
      method: 'DELETE',
      headers: { Cookie: superCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paper_id: paper1.id,
        confirm: true,
        confirm_name: paper1.original_filename,
      }),
    });
    const delProcessedJson = await delProcessedRes.json();
    assert.equal(delProcessedRes.status, 200);
    assert.equal(delProcessedJson.group_recompute?.enqueued, true);

    // Storage file must be gone
    const { data: storageCheck } = await serviceClient.storage
      .from('papers')
      .download(storagePath1);
    assert.equal(storageCheck, null, 'Deleted PDF storage file must be removed');

    // Run recomputed group_analysis -> old cluster from paper1 MUST be gone (replaced, not appended)
    await runPendingGroupJob(groupId);
    const { data: afterDelClusters } = await serviceClient
      .from('question_clusters')
      .select('id, representative_question_text')
      .eq('comparison_group_id', groupId);
    const { data: afterDelAnalytics } = await serviceClient
      .from('group_analytics')
      .select('topic_frequency')
      .eq('comparison_group_id', groupId)
      .single();

    assert.equal(afterDelClusters.length, 1);
    assert.doesNotMatch(afterDelClusters[0].representative_question_text, /Heap/);
    console.log(
      '  ✓ Processed paper delete + recompute proof:',
      JSON.stringify({
        storage_removed: storageCheck === null,
        before_clusters: beforeClusters.length,
        after_unpublish_clusters: afterUnpubClusters.length,
        after_delete_clusters: afterDelClusters.length,
        remaining_topic_frequency: afterDelAnalytics.topic_frequency,
      })
    );
  } finally {
    console.log('[3/4] Cleaning up TEST_ fixtures...');
    await cleanupVerifiedTestFixtures(serviceClient, {
      institutionIds: createdInstitutionIds,
      programIds: createdProgramIds,
      schemeIds: createdSchemeIds,
      paperIds: createdPaperIds,
      storagePaths: createdStoragePaths,
      userIds: createdUserIds,
      discoverByTestPrefixes: true,
      includeEmailPrefixes: ['test_810_'],
    });
    if (server) server.kill('SIGTERM');
    console.log('[4/4] Checking real data integrity...');
    await assertRealDataUnchanged(serviceClient, __realDataSnapshot, 'curriculum-dependencies-and-safe-deletion.mjs');
    console.log('  ✓ Real data (PRSU, SAGEMMC, real paper) verified 100% untouched.');
  }
}

run().catch((err) => {
  console.error('\nTASK 8.10 FAILED:', err);
  process.exit(1);
});
