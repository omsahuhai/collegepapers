#!/usr/bin/env node
// Non-destructive, deterministic TEST_ demo for the explicitly isolated dev DB.
// Credentials must be supplied securely in the environment. Never reads .env.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { PDFDocument } from 'pdf-lib';
import { assertDevEnv } from './assert-dev-env.mjs';

if (!assertDevEnv()) process.exit(1);
assert.ok(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
assert.equal(process.env.AI_PROCESSING_ENABLED, 'false', 'Keep AI paused while seeding.');
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ids = Object.fromEntries(['institution', 'program', 'scheme', 'semester', 'subject', 'offering', 'adoption', 'paper'].map((name, i) => [name, id(7101 + i)]));
async function ensure(table, row) {
  const { data, error } = await client.from(table).select('*').eq('id', row.id).maybeSingle();
  if (error) throw new Error('Could not inspect demo ' + table);
  if (data) {
    for (const key of ['code', 'name', 'subject_code', 'subject_name']) {
      if (row[key]) assert.equal(data[key], row[key], 'Existing demo identity differs. Preserve it for review.');
    }
    return data;
  }
  const inserted = await client.from(table).insert(row).select('*').single();
  if (inserted.error) throw new Error('Could not create demo ' + table);
  return inserted.data;
}
async function run() {
  const existing = await client.from('papers').select('metadata').eq('id', ids.paper).maybeSingle();
  if (existing.error) throw new Error('Could not inspect existing demo paper.');
  if (existing.data) {
    assert.equal(existing.data.metadata?.fixture, 'infrastructure-demo');
    console.log('Existing development demo preserved.');
    return;
  }
  await ensure('institutions', { id: ids.institution, code: 'test-infrastructure-demo', name: 'TEST_ Development University', short_name: 'TEST_DEV', institution_type: 'university', state: 'Chhattisgarh', country_code: 'IN' });
  await ensure('academic_programs', { id: ids.program, code: 'test-demo-bca', name: 'TEST_ Bachelor of Computer Applications', award_name: 'BCA', degree_level: 'undergraduate' });
  await ensure('academic_schemes', { id: ids.scheme, code: 'test-demo-scheme', name: 'TEST_ Development Scheme 2025', authority_institution_id: ids.institution, academic_program_id: ids.program, effective_batch_start: 2025 });
  await ensure('semesters', { id: ids.semester, academic_scheme_id: ids.scheme, semester_number: 1, name: 'Semester 1', display_order: 1 });
  await ensure('scheme_subjects', { id: ids.subject, academic_scheme_id: ids.scheme, semester_id: ids.semester, subject_code: 'TEST_DS101', subject_name: 'TEST_ Data Structures' });
  await ensure('institution_course_offerings', { id: ids.offering, institution_id: ids.institution, academic_program_id: ids.program, awarding_institution_id: ids.institution, examination_authority_id: ids.institution, code: 'test-demo-bca', display_name: 'TEST_ BCA' });
  await ensure('offering_scheme_adoptions', { id: ids.adoption, institution_course_offering_id: ids.offering, academic_scheme_id: ids.scheme, batch_start: 2025, is_current: true });
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  ['TEST_ONLY - CollegePapers development fixture', 'Synthetic Data Structures paper - Semester 1', '1. Explain an array and a linked list. (5 marks)', '2. Write pseudocode for binary search. (5 marks)', 'Fictional test data. No production content.'].forEach((text, i) => page.drawText(text, { x: 40, y: 780 - i * 40, size: 12 }));
  const bytes = Buffer.from(await pdf.save());
  const storagePath = `TEST_demo/${ids.paper}.pdf`;
  // Refuse to overwrite any existing Storage object, including a prior partial run.
  const upload = await client.storage.from('papers').upload(storagePath, bytes, { contentType: 'application/pdf', upsert: false });
  if (upload.error) throw new Error('Demo Storage upload refused. Preserve the existing object and inspect a partial run.');
  const category = await client.from('examination_categories').select('id').eq('category_code', 'semester_exam').single();
  if (category.error) throw new Error('Missing canonical examination category.');
  await ensure('papers', { id: ids.paper, conducting_institution_id: ids.institution, examination_category_id: category.data.id, academic_program_id: ids.program, academic_scheme_id: ids.scheme, semester_id: ids.semester, scheme_subject_id: ids.subject, examination_session: 'May-June 2026', examination_year: 2026, paper_variant: 'main', title: 'TEST_ Data Structures Demo', storage_path: storagePath, original_filename: 'TEST_development_demo.pdf', file_size_bytes: bytes.length, checksum_sha256: crypto.createHash('sha256').update(bytes).digest('hex'), page_count: 1, metadata: { synthetic: true, fixture: 'infrastructure-demo' } });
  const eligibility = await client.from('paper_student_categories').insert({ paper_id: ids.paper, student_category: 'regular' });
  if (eligibility.error) throw new Error('Could not create demo eligibility.');
  const published = await client.from('papers').update({ is_published: true, published_at: new Date().toISOString() }).eq('id', ids.paper);
  if (published.error) throw new Error('Could not publish the synthetic demo.');
  console.log('Seeded 1 TEST_ institution/course/subject and 1 fictional published PDF in development.');
}
run().catch(() => { console.error('Development demo seed stopped. Inspect the exact deterministic fixture IDs before retrying.'); process.exitCode = 1; });
