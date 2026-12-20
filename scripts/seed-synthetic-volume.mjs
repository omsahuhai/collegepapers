#!/usr/bin/env node
/**
 * Task 10.1 — Reusable Realistic Synthetic Volume Seeder & Teardown
 *
 * Targets dev Supabase ONLY (inwwoxirmmmhtjpdeflm). Never touches real data.
 *
 * Usage:
 *   npm run seed:volume -- --seed
 *   npm run seed:volume -- --teardown
 *   npm run seed:volume -- --status
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from './assert-dev-env.mjs';
import {
  assertSafeDeleteManifest,
  cleanupVerifiedTestFixtures,
} from './lib/safe-test-cleanup.mjs';
import {
  assertRealDataUnchanged,
  assertSafeToRunTests,
  captureRealDataSnapshot,
} from './lib/real-data-guards.mjs';

const VOLUME_ROLLUP_DATES = [
  '2024-01-01',
  '2024-01-02',
  '2024-01-03',
  '2024-01-04',
  '2024-01-05',
];

function loadEnvFiles() {
  for (const fname of ['.env', '.env.local']) {
    const envPath = path.join(process.cwd(), fname);
    if (!fs.existsSync(envPath)) continue;
    for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

function chunk(arr, size = 80) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

async function insertBatched(client, table, rows, selectCols = null, batchSize = 100) {
  const inserted = [];
  for (const part of chunk(rows, batchSize)) {
    const q = client.from(table).insert(part);
    const { data, error } = selectCols ? await q.select(selectCols) : await q;
    if (error) {
      throw new Error(`Insert into ${table} failed: ${error.message}`);
    }
    if (data) inserted.push(...data);
  }
  return inserted;
}

async function deleteByIds(client, table, column, ids, batchSize = 80) {
  for (const part of chunk(ids, batchSize)) {
    const { error } = await client.from(table).delete().in(column, part);
    if (error) {
      throw new Error(`Delete from ${table} (${column}) failed: ${error.message}`);
    }
  }
}

async function fetchAllWhere(client, table, selectCols, filterFn) {
  const rows = [];
  let offset = 0;
  while (true) {
    let q = client.from(table).select(selectCols).range(offset, offset + 999);
    if (filterFn) q = filterFn(q);
    const { data, error } = await q;
    if (error) throw new Error(`Select on ${table} failed: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  return rows;
}

function buildRealisticVolumeData() {
  const nonce = crypto.randomBytes(3).toString('hex');

  // 25 institutions: 4 universities, 16 affiliated colleges, 5 autonomous colleges
  const universities = [
    { name: `TEST_VOL_Uni_North_${nonce}`, short_name: 'TVUN', code: `test-vol-uni-1-${nonce}`, institution_type: 'university', district: 'Raipur', state: 'Chhattisgarh', is_active: true },
    { name: `TEST_VOL_Uni_South_${nonce}`, short_name: 'TVUS', code: `test-vol-uni-2-${nonce}`, institution_type: 'university', district: 'Bilaspur', state: 'Chhattisgarh', is_active: true },
    { name: `TEST_VOL_Uni_East_${nonce}`, short_name: 'TVUE', code: `test-vol-uni-3-${nonce}`, institution_type: 'university', district: 'Durg', state: 'Chhattisgarh', is_active: true },
    { name: `TEST_VOL_Uni_West_${nonce}`, short_name: 'TVUW', code: `test-vol-uni-4-${nonce}`, institution_type: 'university', district: 'Korba', state: 'Chhattisgarh', is_active: true },
  ];

  const affiliatedColleges = Array.from({ length: 16 }, (_, idx) => ({
    name: `TEST_VOL_Affiliated_College_${String(idx + 1).padStart(2, '0')}_${nonce}`,
    short_name: `TVAC${idx + 1}`,
    code: `test-vol-ac-${idx + 1}-${nonce}`,
    institution_type: 'affiliated_college',
    district: idx % 2 === 0 ? 'Raipur' : 'Bhilai',
    state: 'Chhattisgarh',
    is_active: idx !== 15, // 15 active, 1 inactive college
  }));

  const autonomousColleges = Array.from({ length: 5 }, (_, idx) => ({
    name: `TEST_VOL_Autonomous_College_${String(idx + 1).padStart(2, '0')}_${nonce}`,
    short_name: `TVAU${idx + 1}`,
    code: `test-vol-au-${idx + 1}-${nonce}`,
    institution_type: 'autonomous_college',
    district: 'Raipur',
    state: 'Chhattisgarh',
    is_active: true,
  }));

  // 4 programs
  const programs = [
    { code: `test-vol-bca-${nonce}`, name: `TEST_VOL_BCA_${nonce}`, award_name: 'BCA', degree_level: 'undergraduate', is_active: true },
    { code: `test-vol-btech-${nonce}`, name: `TEST_VOL_BTech_CSE_${nonce}`, award_name: 'B.Tech', degree_level: 'undergraduate', is_active: true },
    { code: `test-vol-bsc-${nonce}`, name: `TEST_VOL_BSc_IT_${nonce}`, award_name: 'B.Sc', degree_level: 'undergraduate', is_active: true },
    { code: `test-vol-mba-${nonce}`, name: `TEST_VOL_MBA_${nonce}`, award_name: 'MBA', degree_level: 'postgraduate', is_active: true },
  ];

  return { nonce, universities, affiliatedColleges, autonomousColleges, programs };
}

async function seedVolume(client) {
  await assertSafeToRunTests(client);

  const existingTestInsts = await fetchAllWhere(client, 'institutions', 'id, name', (q) =>
    q.ilike('name', 'TEST_VOL_%')
  );
  if (existingTestInsts.length > 0) {
    throw new Error(
      `Found ${existingTestInsts.length} existing TEST_VOL_ institutions. Run '--teardown' first.`
    );
  }

  const realSnap = await captureRealDataSnapshot(client);
  const { data: examCats = [], error: catErr } = await client
    .from('examination_categories')
    .select('id, category_code');
  if (catErr) throw catErr;
  const semCatId = examCats.find((c) => c.category_code === 'semester_exam')?.id;
  const intCatId = examCats.find((c) => c.category_code === 'internal_exams')?.id;
  if (!semCatId || !intCatId) throw new Error('Missing examination_categories seed rows');

  const { nonce, universities, affiliatedColleges, autonomousColleges, programs } =
    buildRealisticVolumeData();

  // 1. Insert 25 institutions
  const insertedUnis = await insertBatched(client, 'institutions', universities, 'id, code, name');
  const insertedAff = await insertBatched(client, 'institutions', affiliatedColleges, 'id, code, name, is_active');
  const insertedAuto = await insertBatched(client, 'institutions', autonomousColleges, 'id, code, name');

  // 2. Relationships (affiliate 16 colleges across the 4 universities; 1 ended historical affiliation)
  const relRows = insertedAff.map((col, idx) => {
    const parentUni = insertedUnis[idx % insertedUnis.length];
    return {
      parent_institution_id: parentUni.id,
      child_institution_id: col.id,
      relationship_type: 'affiliated_to',
      valid_from: '2018-01-01',
      valid_until: idx === 14 ? '2023-06-30' : null, // 14 active, 1 expired, 1 inactive college
    };
  });
  // Autonomous successor transition for autonomous college 0 from uni 0 (ADR-08)
  relRows.push({
    parent_institution_id: insertedUnis[0].id,
    child_institution_id: insertedAuto[0].id,
    relationship_type: 'autonomous_successor_of',
    valid_from: '2022-07-01',
    valid_until: null,
  });
  await insertBatched(client, 'institution_relationships', relRows);

  // 3. Programs
  const insertedProgs = await insertBatched(client, 'academic_programs', programs, 'id, code, name');

  // 4. 6 Academic Schemes (4 university-authored including 2 historical + 2 autonomous-authored)
  const schemeDefs = [
    {
      authority_institution_id: insertedUnis[0].id,
      academic_program_id: insertedProgs[0].id,
      code: `test-vol-sch-bca-old-${nonce}`,
      name: `TEST_VOL_BCA_CBCS_2019_${nonce}`,
      effective_batch_start: 2019,
      effective_batch_end: 2022,
      is_active: true,
    },
    {
      authority_institution_id: insertedUnis[0].id,
      academic_program_id: insertedProgs[0].id,
      code: `test-vol-sch-bca-nep-${nonce}`,
      name: `TEST_VOL_BCA_NEP_2023_${nonce}`,
      effective_batch_start: 2023,
      effective_batch_end: null,
      is_active: true,
    },
    {
      authority_institution_id: insertedUnis[1].id,
      academic_program_id: insertedProgs[1].id,
      code: `test-vol-sch-btech-${nonce}`,
      name: `TEST_VOL_BTech_2021_${nonce}`,
      effective_batch_start: 2021,
      effective_batch_end: null,
      is_active: true,
    },
    {
      authority_institution_id: insertedUnis[2].id,
      academic_program_id: insertedProgs[2].id,
      code: `test-vol-sch-bsc-${nonce}`,
      name: `TEST_VOL_BSc_2022_${nonce}`,
      effective_batch_start: 2022,
      effective_batch_end: null,
      is_active: true,
    },
    {
      authority_institution_id: insertedUnis[3].id,
      academic_program_id: insertedProgs[3].id,
      code: `test-vol-sch-mba-${nonce}`,
      name: `TEST_VOL_MBA_2022_${nonce}`,
      effective_batch_start: 2022,
      effective_batch_end: null,
      is_active: true,
    },
    {
      authority_institution_id: insertedAuto[0].id,
      academic_program_id: insertedProgs[0].id,
      code: `test-vol-sch-auto-${nonce}`,
      name: `TEST_VOL_Auto_BCA_2024_${nonce}`,
      effective_batch_start: 2024,
      effective_batch_end: null,
      is_active: true,
    },
  ];
  const insertedSchemes = await insertBatched(
    client,
    'academic_schemes',
    schemeDefs,
    'id, code, name, authority_institution_id, academic_program_id'
  );

  // 5. Semesters (6 per scheme = 36 semesters) + Scheme Subjects (6 per semester = 216 subjects)
  const semesterDefs = [];
  for (const sch of insertedSchemes) {
    for (let semNum = 1; semNum <= 6; semNum += 1) {
      semesterDefs.push({
        academic_scheme_id: sch.id,
        semester_number: semNum,
        name: `Semester ${semNum}`,
        display_order: semNum,
      });
    }
  }
  const insertedSemesters = await insertBatched(
    client,
    'semesters',
    semesterDefs,
    'id, academic_scheme_id, semester_number'
  );

  const TOPIC_NAMES = [
    'Data Structures and Algorithms',
    'Database Management Systems',
    'Operating Systems',
    'Computer Networks',
    'Software Engineering',
    'Discrete Mathematics',
  ];

  const schemeSubjectDefs = [];
  for (const sem of insertedSemesters) {
    for (let sIdx = 0; sIdx < 6; sIdx += 1) {
      schemeSubjectDefs.push({
        academic_scheme_id: sem.academic_scheme_id,
        semester_id: sem.id,
        subject_code: `TVS${sem.semester_number}0${sIdx + 1}`,
        subject_name: `TEST_VOL_${TOPIC_NAMES[sIdx]}_S${sem.semester_number}`,
        subject_type: sIdx === 5 ? 'elective' : 'core',
        credits: 4,
        is_active: true,
      });
    }
  }
  const insertedSchemeSubjects = await insertBatched(
    client,
    'scheme_subjects',
    schemeSubjectDefs,
    'id, academic_scheme_id, semester_id, subject_code, subject_name'
  );

  // 6. Offerings (~32) & Scheme Adoptions (including multi-scheme historical D4 adoptions)
  const offeringDefs = [];
  // Uni 0 campus offering
  offeringDefs.push({
    institution_id: insertedUnis[0].id,
    academic_program_id: insertedProgs[0].id,
    awarding_institution_id: insertedUnis[0].id,
    examination_authority_id: insertedUnis[0].id,
    code: `test-vol-off-u0-${nonce}`,
    display_name: `TEST_VOL_Campus_BCA_${nonce}`,
    is_active: true,
    _schemeChoices: [insertedSchemes[0], insertedSchemes[1]],
  });
  // Affiliated colleges (each gets 1-2 offerings matching their parent uni's program/scheme)
  for (let i = 0; i < insertedAff.length; i += 1) {
    const col = insertedAff[i];
    const parentIdx = i % insertedUnis.length;
    const prog = insertedProgs[parentIdx];
    const primarySch =
      parentIdx === 0 ? insertedSchemes[1] : insertedSchemes[parentIdx + 1];
    const schChoices = parentIdx === 0 ? [insertedSchemes[0], insertedSchemes[1]] : [primarySch];

    offeringDefs.push({
      institution_id: col.id,
      academic_program_id: prog.id,
      awarding_institution_id: insertedUnis[parentIdx].id,
      examination_authority_id: insertedUnis[parentIdx].id,
      code: `test-vol-off-a${i}-${nonce}`,
      display_name: `TEST_VOL_${prog.award_name}_Regular_${i + 1}_${nonce}`,
      is_active: true,
      _schemeChoices: schChoices,
    });
    if (i < 6) {
      // Extra second offering on first 6 colleges
      offeringDefs.push({
        institution_id: col.id,
        academic_program_id: insertedProgs[2].id,
        awarding_institution_id: insertedUnis[2].id,
        examination_authority_id: insertedUnis[2].id,
        code: `test-vol-off-a${i}-2-${nonce}`,
        display_name: `TEST_VOL_BSc_IT_${i + 1}_${nonce}`,
        is_active: true,
        _schemeChoices: [insertedSchemes[3]],
      });
    }
  }
  // Autonomous colleges
  for (let i = 0; i < insertedAuto.length; i += 1) {
    const autoCol = insertedAuto[i];
    const schChoices =
      i === 0 ? [insertedSchemes[0], insertedSchemes[5]] : [insertedSchemes[1]];
    offeringDefs.push({
      institution_id: autoCol.id,
      academic_program_id: insertedProgs[0].id,
      awarding_institution_id: autoCol.id,
      examination_authority_id: autoCol.id,
      code: `test-vol-off-au${i}-${nonce}`,
      display_name: `TEST_VOL_Autonomous_BCA_${i + 1}_${nonce}`,
      is_active: true,
      _schemeChoices: schChoices,
    });
  }

  const insertedOfferings = await insertBatched(
    client,
    'institution_course_offerings',
    offeringDefs.map(({ _schemeChoices, ...row }) => row),
    'id, institution_id, academic_program_id, code'
  );

  const adoptionDefs = [];
  for (let i = 0; i < insertedOfferings.length; i += 1) {
    const off = insertedOfferings[i];
    const choices = offeringDefs[i]._schemeChoices;
    if (choices.length === 2) {
      adoptionDefs.push({
        institution_course_offering_id: off.id,
        academic_scheme_id: choices[0].id,
        batch_start: 2019,
        batch_end: 2022,
        is_current: false,
      });
      adoptionDefs.push({
        institution_course_offering_id: off.id,
        academic_scheme_id: choices[1].id,
        batch_start: 2023,
        batch_end: null,
        is_current: true,
      });
    } else {
      adoptionDefs.push({
        institution_course_offering_id: off.id,
        academic_scheme_id: choices[0].id,
        batch_start: 2021,
        batch_end: null,
        is_current: true,
      });
    }
  }
  await insertBatched(client, 'offering_scheme_adoptions', adoptionDefs);

  // 7. Assessment types (10 across autonomous + affiliated colleges)
  const assessDefs = [];
  for (let i = 0; i < 10; i += 1) {
    const inst = i < 5 ? insertedAuto[i] : insertedAff[i - 5];
    assessDefs.push({
      examination_category_id: intCatId,
      institution_id: inst.id,
      code: `test-vol-cia-${i + 1}-${nonce}`,
      name: `TEST_VOL_CIA_${i + 1}`,
      display_order: 1,
      is_active: true,
    });
  }
  const insertedAssessTypes = await insertBatched(
    client,
    'assessment_types',
    assessDefs,
    'id, institution_id'
  );
  const assessByInst = new Map(insertedAssessTypes.map((a) => [a.institution_id, a.id]));

  // 8. Local elective subjects (~20 across offerings)
  const semsByScheme = new Map();
  for (const sem of insertedSemesters) {
    if (!semsByScheme.has(sem.academic_scheme_id)) semsByScheme.set(sem.academic_scheme_id, []);
    semsByScheme.get(sem.academic_scheme_id).push(sem);
  }
  const subjectsBySchemeSem = new Map();
  for (const sub of insertedSchemeSubjects) {
    const k = `${sub.academic_scheme_id}:${sub.semester_id}`;
    if (!subjectsBySchemeSem.has(k)) subjectsBySchemeSem.set(k, []);
    subjectsBySchemeSem.get(k).push(sub);
  }

  const localSubjDefs = [];
  for (let i = 0; i < Math.min(20, insertedOfferings.length); i += 1) {
    const off = insertedOfferings[i];
    const primarySch = offeringDefs[i]._schemeChoices[offeringDefs[i]._schemeChoices.length - 1];
    const sem1 = semsByScheme.get(primarySch.id)?.[0];
    if (!sem1) continue;
    localSubjDefs.push({
      institution_course_offering_id: off.id,
      semester_id: sem1.id,
      subject_code: `TVL${i + 101}`,
      subject_name: `TEST_VOL_Local_Elective_${i + 1}_${nonce}`,
      subject_type: 'elective',
      credits: 3,
      is_active: true,
    });
  }
  const insertedLocalSubjs = await insertBatched(
    client,
    'offering_local_subjects',
    localSubjDefs,
    'id, institution_course_offering_id, semester_id'
  );
  const localByOffering = new Map(
    insertedLocalSubjs.map((ls) => [ls.institution_course_offering_id, ls])
  );

  // 9. ~420 Realistic Papers across years (2020..2025), subjects, semester_exam & internal_exams, published & drafts
  const YEARS = [2020, 2021, 2022, 2023, 2024, 2025];
  const SESSIONS = ['May-June', 'Nov-Dec', 'Winter', 'Summer'];
  const paperDefs = [];
  const paperMetaForCats = [];

  for (let idx = 0; idx < 420; idx += 1) {
    const offIdx = idx % insertedOfferings.length;
    const off = insertedOfferings[offIdx];
    const schChoices = offeringDefs[offIdx]._schemeChoices;
    const sch = schChoices[idx % schChoices.length];
    const sems = semsByScheme.get(sch.id) || [];
    const sem = sems[idx % sems.length];
    const subjs = subjectsBySchemeSem.get(`${sch.id}:${sem.id}`) || [];
    const subj = subjs[idx % subjs.length];

    const instAssessId = assessByInst.get(off.institution_id) || null;
    const isInternal = Boolean(instAssessId && idx % 7 === 0);
    const localSubj = !isInternal && idx % 15 === 0 ? localByOffering.get(off.id) : null;
    const useLocal = Boolean(localSubj && localSubj.semester_id === sem.id);

    const year = YEARS[idx % YEARS.length];
    const sess = `${SESSIONS[idx % SESSIONS.length]} ${year}`;
    const isPublished = idx % 8 !== 0; // ~87.5% published
    const paperId = crypto.randomUUID();
    const isRegularAndPrivate = !isInternal && idx % 3 === 0;

    paperDefs.push({
      id: paperId,
      conducting_institution_id: off.institution_id,
      examination_category_id: isInternal ? intCatId : semCatId,
      assessment_type_id: isInternal ? instAssessId : null,
      academic_program_id: off.academic_program_id,
      academic_scheme_id: sch.id,
      semester_id: sem.id,
      scheme_subject_id: useLocal ? null : subj.id,
      offering_local_subject_id: useLocal ? localSubj.id : null,
      examination_session: sess,
      examination_year: year,
      paper_variant: idx % 7 === 0 ? 'atkt' : 'main',
      title: `TEST_VOL_Paper_${idx + 1}_${subj.subject_code}_${year}`,
      storage_bucket: 'papers',
      storage_path: `question-papers/test-vol-${nonce}/p-${idx + 1}-${paperId.slice(0, 8)}.pdf`,
      original_filename: `TEST_VOL_${subj.subject_code}_${year}_${idx + 1}.pdf`,
      mime_type: 'application/pdf',
      file_size_bytes: 180000 + (idx % 20) * 25000,
      checksum_sha256: crypto
        .createHash('sha256')
        .update(`test-vol-paper-${nonce}-${idx}`)
        .digest('hex'),
      is_published: isPublished,
      published_at: isPublished ? new Date(Date.now() - (idx % 90) * 86400000).toISOString() : null,
    });

    paperMetaForCats.push({
      paper_id: paperId,
      isInternal,
      isPublished,
      isRegularAndPrivate,
      instId: off.institution_id,
    });
  }

  await insertBatched(client, 'papers', paperDefs);

  const pscRows = [];
  const visRows = [];
  for (let i = 0; i < paperMetaForCats.length; i += 1) {
    const m = paperMetaForCats[i];
    pscRows.push({ paper_id: m.paper_id, student_category: 'regular' });
    if (m.isRegularAndPrivate) {
      pscRows.push({ paper_id: m.paper_id, student_category: 'private' });
    }
    if (!m.isInternal && i % 25 === 0) {
      // Manual visibility include/exclude across institutions (semester exams only)
      const targetInst = insertedAff[(i + 3) % insertedAff.length];
      if (targetInst.id !== m.instId) {
        visRows.push({
          paper_id: m.paper_id,
          institution_id: targetInst.id,
          source: 'manual',
          decision: i % 50 === 0 ? 'exclude' : 'include',
          reason: 'TEST_VOL_synthetic_override',
        });
      }
    }
  }
  await insertBatched(client, 'paper_student_categories', pscRows);
  if (visRows.length > 0) {
    await insertBatched(client, 'paper_institution_visibility', visRows);
  }

  // 10. Comparison groups (~25) + group_analytics + question_clusters + paper_intelligence (80) + paper_questions (~960) + jobs (~100)
  const groupKeyMap = new Map();
  for (const p of paperDefs.slice(0, 120)) {
    const gk = [
      p.conducting_institution_id,
      p.examination_category_id,
      p.academic_program_id,
      p.academic_scheme_id,
      p.semester_id,
      p.scheme_subject_id || '',
      p.offering_local_subject_id || '',
      p.assessment_type_id || '',
    ].join('|');
    if (!groupKeyMap.has(gk) && groupKeyMap.size < 25) {
      groupKeyMap.set(gk, {
        id: crypto.randomUUID(),
        conducting_institution_id: p.conducting_institution_id,
        examination_category_id: p.examination_category_id,
        academic_program_id: p.academic_program_id,
        academic_scheme_id: p.academic_scheme_id,
        semester_id: p.semester_id,
        scheme_subject_id: p.scheme_subject_id,
        offering_local_subject_id: p.offering_local_subject_id,
        assessment_type_id: p.assessment_type_id,
        needs_recompute: groupKeyMap.size % 5 === 0,
        last_computed_at: new Date().toISOString(),
      });
    }
  }
  const groupDefs = Array.from(groupKeyMap.values());
  await insertBatched(client, 'paper_comparison_groups', groupDefs);

  const clusterDefs = [];
  const analyticsDefs = [];
  for (const g of groupDefs) {
    clusterDefs.push({
      id: crypto.randomUUID(),
      comparison_group_id: g.id,
      representative_question_text: 'Explain B-Tree indexing, page splits, and database normalization forms with examples.',
    });
    analyticsDefs.push({
      comparison_group_id: g.id,
      schema_version: 1,
      topic_frequency: {
        total_papers: 4,
        top_topics: ['Normalization', 'Indexing', 'Transactions'],
        topics: {
          Normalization: { question_count: 6, paper_count: 4, total_marks: 48, share_pct: 40, years: [2022, 2023, 2024, 2025] },
          Indexing: { question_count: 4, paper_count: 3, total_marks: 32, share_pct: 28, years: [2023, 2024, 2025] },
          Transactions: { question_count: 3, paper_count: 3, total_marks: 24, share_pct: 20, years: [2022, 2024, 2025] },
        },
      },
      marks_distribution: { avg_marks_per_question: 8, min_marks: 2, max_marks: 15, total_marks_observed: 104 },
      year_trends: { years_covered: [2022, 2023, 2024, 2025] },
      pattern_changes: { summary: 'Consistent 8-mark theory + numerical split.' },
    });
  }
  await insertBatched(client, 'question_clusters', clusterDefs);
  await insertBatched(client, 'group_analytics', analyticsDefs);

  const QUESTION_BODIES = [
    'Define BCNF and third normal form (3NF) with a concrete relational schema example.',
    'Explain binary search trees, AVL rotations, and time complexity of balancing operations.',
    'Compare paging and segmentation in operating system memory management with page table lookup.',
    'Describe TCP three-way handshake, congestion control, and sliding window flow control.',
    'Illustrate deadlock avoidance using Banker algorithm with a safe sequence trace.',
    'Discuss ACID properties, serializability, and two-phase locking in database transactions.',
    'Write an algorithm for Dijkstra shortest path and analyze priority queue complexity.',
    'Differentiate Waterfall, Agile Scrum, and spiral software development lifecycle models.',
    'Explain CPU scheduling policies: Round Robin, SJF, and multilevel feedback queue.',
    'Describe normalization anomalies (insertion, deletion, update) and functional dependency closure.',
    'Explain B+ tree indexing vs hash indexing for range queries in relational databases.',
    'Discuss OSI seven-layer model vs TCP/IP protocol suite responsibilities.',
  ];

  const intelDefs = [];
  const questionDefs = [];
  const jobDefs = [];
  const clusterByGroupId = new Map(clusterDefs.map((c) => [c.comparison_group_id, c.id]));

  for (let i = 0; i < 80; i += 1) {
    const p = paperDefs[i];
    const intelId = crypto.randomUUID();
    intelDefs.push({
      id: intelId,
      paper_id: p.id,
      status: 'completed',
      summary: { overview: `TEST_VOL summary for ${p.title}`, total_questions: 12 },
      syllabus_weightage: { 'Unit 1': 25, 'Unit 2': 25, 'Unit 3': 25, 'Unit 4': 25 },
      topic_frequency: { Normalization: 3, Indexing: 2, Transactions: 2 },
      model_name: 'gemini-3.5-flash-lite',
      prompt_version: 'v1',
      processed_at: new Date().toISOString(),
    });

    const gk = [
      p.conducting_institution_id,
      p.examination_category_id,
      p.academic_program_id,
      p.academic_scheme_id,
      p.semester_id,
      p.scheme_subject_id || '',
      p.offering_local_subject_id || '',
      p.assessment_type_id || '',
    ].join('|');
    const groupId = groupKeyMap.get(gk)?.id || null;
    const clusterId = groupId ? clusterByGroupId.get(groupId) || null : null;

    for (let qIdx = 0; qIdx < 12; qIdx += 1) {
      questionDefs.push({
        paper_intelligence_id: intelId,
        question_cluster_id: qIdx === 0 ? clusterId : null,
        question_number: `Q.${qIdx + 1}`,
        question_text: `${QUESTION_BODIES[qIdx]} (TEST_VOL_${i + 1}_${qIdx + 1})`,
        marks: qIdx < 4 ? 2 : 8,
        section_label: qIdx < 4 ? 'Section A' : 'Section B',
        unit_reference: `Unit ${(qIdx % 4) + 1}`,
        topic_tags: [TOPIC_NAMES[qIdx % TOPIC_NAMES.length]],
        display_order: qIdx + 1,
        question_type: 'standalone',
      });
    }

    jobDefs.push({
      paper_id: p.id,
      job_type: 'paper_extraction',
      status: i % 15 === 0 ? 'dead_letter' : 'completed',
      attempt_count: i % 15 === 0 ? 3 : 1,
      max_attempts: 3,
      error_message: i % 15 === 0 ? 'TEST_VOL simulated dead letter' : null,
      finished_at: new Date().toISOString(),
    });
  }

  await insertBatched(client, 'paper_intelligence', intelDefs);
  await insertBatched(client, 'paper_questions', questionDefs, null, 150);
  await insertBatched(client, 'paper_processing_jobs', jobDefs);

  // 11. Synthetic rollup rows (on historical test dates 2024-01-01..2024-01-05)
  const interactionRollupDefs = [];
  for (let i = 0; i < 60; i += 1) {
    const inst = insertedAff[i % insertedAff.length];
    const dateStr = VOLUME_ROLLUP_DATES[i % VOLUME_ROLLUP_DATES.length];
    const evType = i % 3 === 0 ? 'page_view' : i % 3 === 1 ? 'click' : 'search';
    interactionRollupDefs.push({
      rollup_date: dateStr,
      event_type: evType,
      target_type: 'institution',
      target_ref_id: inst.id,
      target_label: `TEST_VOL_${inst.short_name}_${i}`,
      institution_id: inst.id,
      hit_count: 5 + (i % 40),
      distinct_visitor_count: 2 + (i % 15),
    });
  }
  await insertBatched(client, 'daily_interaction_rollups', interactionRollupDefs);

  const searchRollupDefs = [];
  for (let dIdx = 0; dIdx < VOLUME_ROLLUP_DATES.length; dIdx += 1) {
    const d = VOLUME_ROLLUP_DATES[dIdx];
    for (let tIdx = 0; tIdx < 5; tIdx += 1) {
      searchRollupDefs.push({
        rollup_date: d,
        normalized_term: `test_vol_term_${tIdx + 1}`,
        hit_count: 10 + tIdx * 3 + dIdx,
        distinct_visitor_count: 4 + tIdx,
        is_suppressed_bucket: false,
      });
    }
    searchRollupDefs.push({
      rollup_date: d,
      normalized_term: 'other',
      hit_count: 4 + dIdx,
      distinct_visitor_count: 2,
      is_suppressed_bucket: true,
    });
  }
  await insertBatched(client, 'daily_search_term_rollups', searchRollupDefs);

  await assertRealDataUnchanged(client, realSnap, 'seed-synthetic-volume');

  return {
    nonce,
    counts: {
      institutions: insertedUnis.length + insertedAff.length + insertedAuto.length,
      relationships: relRows.length,
      programs: insertedProgs.length,
      schemes: insertedSchemes.length,
      semesters: insertedSemesters.length,
      scheme_subjects: insertedSchemeSubjects.length,
      offerings: insertedOfferings.length,
      adoptions: adoptionDefs.length,
      local_subjects: insertedLocalSubjs.length,
      assessment_types: insertedAssessTypes.length,
      papers: paperDefs.length,
      paper_student_categories: pscRows.length,
      paper_institution_visibility: visRows.length,
      comparison_groups: groupDefs.length,
      paper_intelligence: intelDefs.length,
      paper_questions: questionDefs.length,
      paper_processing_jobs: jobDefs.length,
      daily_interaction_rollups: interactionRollupDefs.length,
      daily_search_term_rollups: searchRollupDefs.length,
    },
  };
}

async function teardownVolume(client) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const instRows = await fetchAllWhere(client, 'institutions', 'id, name, code', (q) =>
    q.or('name.ilike.TEST_%,code.ilike.test-%')
  );
  const progRows = await fetchAllWhere(client, 'academic_programs', 'id, name, code', (q) =>
    q.or('name.ilike.TEST_%,code.ilike.test-%')
  );
  const instIds = instRows.map((r) => r.id);
  const progIds = progRows.map((r) => r.id);

  let schemeRows = [];
  if (instIds.length > 0 || progIds.length > 0) {
    const schByName = await fetchAllWhere(
      client,
      'academic_schemes',
      'id, name, code, authority_institution_id, academic_program_id',
      (q) => q.or('name.ilike.TEST_%,code.ilike.test-%')
    );
    const map = new Map(schByName.map((s) => [s.id, s]));
    for (const part of chunk(instIds, 60)) {
      const { data = [] } = await client
        .from('academic_schemes')
        .select('id, name, code, authority_institution_id, academic_program_id')
        .in('authority_institution_id', part);
      for (const s of data) map.set(s.id, s);
    }
    for (const part of chunk(progIds, 60)) {
      const { data = [] } = await client
        .from('academic_schemes')
        .select('id, name, code, authority_institution_id, academic_program_id')
        .in('academic_program_id', part);
      for (const s of data) map.set(s.id, s);
    }
    schemeRows = Array.from(map.values());
  }
  const schemeIds = schemeRows.map((s) => s.id);

  const paperMap = new Map();
  const byFile = await fetchAllWhere(
    client,
    'papers',
    'id, original_filename, storage_path, conducting_institution_id',
    (q) => q.ilike('original_filename', 'TEST_%')
  );
  for (const p of byFile) paperMap.set(p.id, p);
  for (const part of chunk(instIds, 60)) {
    const { data = [] } = await client
      .from('papers')
      .select('id, original_filename, storage_path, conducting_institution_id')
      .in('conducting_institution_id', part);
    for (const p of data) paperMap.set(p.id, p);
  }
  const paperRows = Array.from(paperMap.values());
  const paperIds = paperRows.map((p) => p.id);

  assertSafeDeleteManifest({
    supabaseUrl,
    institutions: instRows,
    programs: progRows,
    schemes: schemeRows,
    papers: paperRows,
  });

  // Delete synthetic rollup rows
  if (instIds.length > 0) {
    await deleteByIds(client, 'daily_interaction_rollups', 'institution_id', instIds, 60);
  }
  await client
    .from('daily_interaction_rollups')
    .delete()
    .in('rollup_date', VOLUME_ROLLUP_DATES)
    .ilike('target_label', 'TEST_VOL_%');
  await client
    .from('daily_search_term_rollups')
    .delete()
    .in('rollup_date', VOLUME_ROLLUP_DATES);

  // Delete paper AI children in chunks before papers
  if (paperIds.length > 0) {
    const intelIds = [];
    for (const part of chunk(paperIds, 80)) {
      const { data = [] } = await client
        .from('paper_intelligence')
        .select('id')
        .in('paper_id', part);
      intelIds.push(...data.map((r) => r.id));
    }
    if (intelIds.length > 0) {
      await deleteByIds(client, 'paper_questions', 'paper_intelligence_id', intelIds, 60);
    }
    await deleteByIds(client, 'paper_institution_visibility', 'paper_id', paperIds, 80);
    await deleteByIds(client, 'paper_processing_jobs', 'paper_id', paperIds, 80);
    await deleteByIds(client, 'paper_intelligence', 'paper_id', paperIds, 80);
    await deleteByIds(client, 'paper_student_categories', 'paper_id', paperIds, 80);
    await deleteByIds(client, 'papers', 'id', paperIds, 80);
  }

  // Delete comparison groups + clusters + analytics
  if (instIds.length > 0) {
    const groupIds = [];
    for (const part of chunk(instIds, 60)) {
      const { data = [] } = await client
        .from('paper_comparison_groups')
        .select('id')
        .in('conducting_institution_id', part);
      groupIds.push(...data.map((g) => g.id));
    }
    if (groupIds.length > 0) {
      await deleteByIds(client, 'paper_processing_jobs', 'target_comparison_group_id', groupIds, 80);
      await deleteByIds(client, 'question_clusters', 'comparison_group_id', groupIds, 80);
      await deleteByIds(client, 'group_analytics', 'comparison_group_id', groupIds, 80);
      await deleteByIds(client, 'paper_comparison_groups', 'id', groupIds, 80);
    }
  }

  // Offerings, adoptions, local subjects, scheme subjects, semesters, relationships, roots
  const offMap = new Map();
  for (const part of chunk(instIds, 60)) {
    const { data = [] } = await client
      .from('institution_course_offerings')
      .select('id')
      .in('institution_id', part);
    for (const o of data) offMap.set(o.id, o);
  }
  for (const part of chunk(progIds, 60)) {
    const { data = [] } = await client
      .from('institution_course_offerings')
      .select('id')
      .in('academic_program_id', part);
    for (const o of data) offMap.set(o.id, o);
  }
  const offIds = Array.from(offMap.keys());
  if (offIds.length > 0) {
    await deleteByIds(client, 'offering_local_subjects', 'institution_course_offering_id', offIds, 60);
    await deleteByIds(client, 'offering_scheme_adoptions', 'institution_course_offering_id', offIds, 60);
  }
  if (schemeIds.length > 0) {
    await deleteByIds(client, 'offering_scheme_adoptions', 'academic_scheme_id', schemeIds, 60);
    await deleteByIds(client, 'scheme_subjects', 'academic_scheme_id', schemeIds, 60);
    await deleteByIds(client, 'semesters', 'academic_scheme_id', schemeIds, 60);
  }
  if (instIds.length > 0) {
    await deleteByIds(client, 'assessment_types', 'institution_id', instIds, 60);
  }
  if (offIds.length > 0) {
    await deleteByIds(client, 'institution_course_offerings', 'id', offIds, 60);
  }
  if (schemeIds.length > 0) {
    await deleteByIds(client, 'academic_schemes', 'id', schemeIds, 60);
  }
  if (progIds.length > 0) {
    await deleteByIds(client, 'academic_programs', 'id', progIds, 60);
  }
  if (instIds.length > 0) {
    for (const part of chunk(instIds, 40)) {
      await client
        .from('institution_relationships')
        .delete()
        .or(`parent_institution_id.in.(${part.join(',')}),child_institution_id.in.(${part.join(',')})`);
    }
    await deleteByIds(client, 'institutions', 'id', instIds, 60);
  }

  // Final pass with shared helper in case any residual small TEST_ fixtures exist
  await cleanupVerifiedTestFixtures(client, {});

  return {
    deleted: {
      institutions: instIds.length,
      programs: progIds.length,
      schemes: schemeIds.length,
      offerings: offIds.length,
      papers: paperIds.length,
    },
  };
}

async function printStatus(client) {
  const [instRes, progRes, schRes, paperRes, qRes] = await Promise.all([
    client.from('institutions').select('id', { count: 'exact', head: true }).ilike('name', 'TEST_%'),
    client.from('academic_programs').select('id', { count: 'exact', head: true }).ilike('name', 'TEST_%'),
    client.from('academic_schemes').select('id', { count: 'exact', head: true }).ilike('name', 'TEST_%'),
    client.from('papers').select('id', { count: 'exact', head: true }).ilike('original_filename', 'TEST_%'),
    client.from('paper_questions').select('id', { count: 'exact', head: true }).ilike('question_text', '%TEST_VOL_%'),
  ]);
  console.log('[seed-volume:status]', {
    test_institutions: instRes.count ?? 0,
    test_programs: progRes.count ?? 0,
    test_schemes: schRes.count ?? 0,
    test_papers: paperRes.count ?? 0,
    test_questions: qRes.count ?? 0,
  });
}

async function main() {
  loadEnvFiles();
  if (!assertDevEnv()) process.exit(1);

  const args = new Set(process.argv.slice(2));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY');
    process.exit(1);
  }
  const client = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (args.has('--seed')) {
    const res = await seedVolume(client);
    console.log('[seed-volume:seed] OK:', JSON.stringify(res));
  } else if (args.has('--teardown')) {
    const res = await teardownVolume(client);
    console.log('[seed-volume:teardown] OK:', JSON.stringify(res));
  } else {
    await printStatus(client);
  }
}

main().catch((err) => {
  console.error('[seed-volume] ERROR:', err.message);
  process.exit(1);
});
