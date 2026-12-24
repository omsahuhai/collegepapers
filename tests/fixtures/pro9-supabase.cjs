const path = require('node:path');
const fs = require('node:fs');

const runDir = process.env.PRO9_TEST_RUN_DIR || '/tmp';
const modePath = path.join(runDir, 'pro9-fixture-mode');
const queryLogPath = path.join(runDir, 'pro9-fixture-queries.log');
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const sem1 = { id: uuid(4), semester_number: 1, name: 'Semester 1' };
const sem2 = { id: uuid(36), semester_number: 2, name: 'Semester 2' };
const allSemesters = [
  { ...sem1, academic_scheme_id: uuid(3) },
  { ...sem2, academic_scheme_id: uuid(34) },
  { ...sem1, academic_scheme_id: uuid(40) },
  { ...sem1, academic_scheme_id: uuid(205) },
  { ...sem1, academic_scheme_id: uuid(234) },
  { ...sem1, academic_scheme_id: uuid(304) },
];

const institutions = [
  {
    id: uuid(1),
    code: 'TEST_college',
    name: 'TEST_College <example>',
    short_name: 'TEST_C',
    institution_type: 'autonomous_college',
    district: 'Raipur',
    state: 'Chhattisgarh',
    is_active: true,
  },
  {
    id: uuid(200),
    code: 'TEST_univ',
    name: 'TEST_University',
    short_name: 'TU',
    institution_type: 'university',
    district: 'Raipur',
    state: 'Chhattisgarh',
    is_active: true,
  },
  {
    id: uuid(201),
    code: 'TEST_aff_college',
    name: 'TEST_Affiliated_College',
    short_name: 'TAC',
    institution_type: 'affiliated_college',
    district: 'Bilaspur',
    state: 'TEST_State',
    is_active: true,
  },
  {
    id: uuid(220),
    code: 'TEST_peer_empty',
    name: 'TEST_Peer_Empty',
    short_name: 'TPE',
    institution_type: 'affiliated_college',
    district: 'Durg',
    state: 'Chhattisgarh',
    is_active: true,
  },
  {
    id: uuid(300),
    code: 'TEST_empty_inst',
    name: 'TEST_Empty_Inst',
    short_name: 'TEI',
    institution_type: 'autonomous_college',
    district: null,
    state: null,
    is_active: true,
  },
  {
    id: uuid(310),
    code: 'TEST_empty_univ',
    name: 'TEST_Empty_Univ',
    short_name: 'TEU',
    institution_type: 'university',
    district: null,
    state: null,
    is_active: true,
  },
  {
    id: uuid(230),
    code: 'TEST_orphan_college',
    name: 'TEST_Orphan_College',
    short_name: 'TOC',
    institution_type: 'affiliated_college',
    district: 'Korba',
    state: 'Chhattisgarh',
    is_active: true,
  },
];

const instById = new Map(institutions.map((i) => [i.id, i]));

const relationships = [
  {
    id: uuid(210),
    parent_institution_id: uuid(200),
    child_institution_id: uuid(201),
    relationship_type: 'affiliated_to',
    valid_from: '2020-01-01',
    valid_until: null,
  },
  {
    id: uuid(221),
    parent_institution_id: uuid(200),
    child_institution_id: uuid(220),
    relationship_type: 'affiliated_to',
    valid_from: '2020-01-01',
    valid_until: null,
  },
];

const adoptions = [
  {
    id: uuid(30),
    institution_course_offering_id: uuid(2),
    academic_scheme_id: uuid(3),
    is_current: true,
    batch_start: 2022,
    academic_schemes: { id: uuid(3), name: 'TEST_Scheme', code: 'TS' },
  },
  {
    id: uuid(33),
    institution_course_offering_id: uuid(31),
    academic_scheme_id: uuid(34),
    is_current: false,
    batch_start: 2018,
    academic_schemes: { id: uuid(34), name: 'TEST_HistScheme', code: 'THS' },
  },
  {
    id: uuid(39),
    institution_course_offering_id: uuid(37),
    academic_scheme_id: uuid(40),
    is_current: true,
    batch_start: 2024,
    academic_schemes: { id: uuid(40), name: 'TEST_EmptyScheme', code: 'TES' },
  },
  {
    id: uuid(204),
    institution_course_offering_id: uuid(202),
    academic_scheme_id: uuid(205),
    is_current: true,
    batch_start: 2023,
    academic_schemes: { id: uuid(205), name: 'TEST_AffScheme', code: 'TAS' },
  },
  {
    id: uuid(224),
    institution_course_offering_id: uuid(222),
    academic_scheme_id: uuid(205),
    is_current: true,
    batch_start: 2023,
    academic_schemes: { id: uuid(205), name: 'TEST_AffScheme', code: 'TAS' },
  },
  {
    id: uuid(303),
    institution_course_offering_id: uuid(301),
    academic_scheme_id: uuid(304),
    is_current: true,
    batch_start: 2023,
    academic_schemes: { id: uuid(304), name: 'TEST_EmptyInstScheme', code: 'TEIS' },
  },
  {
    id: uuid(233),
    institution_course_offering_id: uuid(231),
    academic_scheme_id: uuid(234),
    is_current: true,
    batch_start: 2023,
    academic_schemes: { id: uuid(234), name: 'TEST_OrphanScheme', code: 'TOS' },
  },
];

const offerings = [
  {
    id: uuid(2),
    institution_id: uuid(1),
    code: 'TEST_program',
    display_name: 'TEST_Programme',
    is_active: true,
    academic_program_id: uuid(5),
    academic_programs: { name: 'TEST_Programme', code: 'TP', award_name: 'B.Sc.', degree_level: 'UG' },
    adoptions: [adoptions[0]],
  },
  {
    id: uuid(31),
    institution_id: uuid(1),
    code: 'TEST_hist_prog',
    display_name: 'TEST_Historical_Prog',
    is_active: true,
    academic_program_id: uuid(32),
    academic_programs: { name: 'TEST_Historical_Prog', code: 'THP', award_name: 'B.A.', degree_level: 'UG' },
    adoptions: [adoptions[1]],
  },
  {
    id: uuid(37),
    institution_id: uuid(1),
    code: 'TEST_empty_off',
    display_name: 'TEST_Empty_Off',
    is_active: true,
    academic_program_id: uuid(38),
    academic_programs: { name: 'TEST_Empty_Off', code: 'TEO', award_name: 'B.Com.', degree_level: 'UG' },
    adoptions: [adoptions[2]],
  },
  {
    id: uuid(202),
    institution_id: uuid(201),
    code: 'TEST_aff_prog',
    display_name: 'TEST_Aff_Prog',
    is_active: true,
    academic_program_id: uuid(203),
    academic_programs: { name: 'TEST_Aff_Prog', code: 'TAP', award_name: 'BCA', degree_level: 'UG' },
    adoptions: [adoptions[3]],
  },
  {
    id: uuid(222),
    institution_id: uuid(220),
    code: 'TEST_peer_prog',
    display_name: 'TEST_Peer_Prog',
    is_active: true,
    academic_program_id: uuid(203),
    academic_programs: { name: 'TEST_Peer_Prog', code: 'TPP', award_name: 'BCA', degree_level: 'UG' },
    adoptions: [adoptions[4]],
  },
  {
    id: uuid(301),
    institution_id: uuid(300),
    code: 'TEST_empty_inst_prog',
    display_name: 'TEST_Empty_Inst_Prog',
    is_active: true,
    academic_program_id: uuid(302),
    academic_programs: { name: 'TEST_Empty_Inst_Prog', code: 'TEIP', award_name: 'BBA', degree_level: 'UG' },
    adoptions: [adoptions[5]],
  },
  {
    id: uuid(231),
    institution_id: uuid(230),
    code: 'TEST_orphan_prog',
    display_name: 'TEST_Orphan_Prog',
    is_active: true,
    academic_program_id: uuid(232),
    academic_programs: { name: 'TEST_Orphan_Prog', code: 'TOP', award_name: 'B.Sc.', degree_level: 'UG' },
    adoptions: [adoptions[6]],
  },
];

const pro9Subjects = [
  { id: uuid(10), subject_code: 'TEST_normal', subject_name: 'TEST_Normal', academic_scheme_id: uuid(3) },
  { id: uuid(11), subject_code: 'TEST_100%', subject_name: 'TEST_Percent', academic_scheme_id: uuid(3) },
  { id: uuid(12), subject_code: 'TEST_private', subject_name: 'TEST_Private', academic_scheme_id: uuid(3) },
  { id: uuid(13), subject_code: 'TEST_hidden', subject_name: 'TEST_Hidden', academic_scheme_id: uuid(3) },
  { id: uuid(14), subject_code: 'TEST_local', subject_name: 'TEST_Local', academic_scheme_id: uuid(3), isLocal: true, institution_course_offering_id: uuid(2) },
  { id: uuid(15), subject_code: 'TEST_draft', subject_name: 'TEST_Draft', academic_scheme_id: uuid(3) },
  { id: uuid(16), subject_code: null, subject_name: 'TEST_हिन्दी', academic_scheme_id: uuid(3) },
  { id: uuid(17), subject_code: 'TEST_normal', subject_name: 'TEST_Normal duplicate', academic_scheme_id: uuid(3) },
  { id: uuid(18), subject_code: 'TEST_%20', subject_name: 'TEST_Encoded', academic_scheme_id: uuid(3) },
  { id: uuid(19), subject_code: '.', subject_name: 'TEST_DotSafe', academic_scheme_id: uuid(3) },
  { id: uuid(20), subject_code: '..', subject_name: '..', academic_scheme_id: uuid(3) },
  { id: uuid(21), subject_code: '.', subject_name: 'TEST_collision', academic_scheme_id: uuid(3) },
  { id: uuid(22), subject_code: 'TEST_pair_A', subject_name: 'TEST_SameLabel', academic_scheme_id: uuid(3) },
  { id: uuid(23), subject_code: 'TEST_pair_B', subject_name: 'TEST_SameLabel', academic_scheme_id: uuid(3) },
  { id: uuid(24), subject_code: 'TEST_collision', subject_name: 'TEST_AExisting', academic_scheme_id: uuid(3) },
  { id: uuid(25), subject_code: 'TEST_shared', subject_name: 'TEST_Shared', academic_scheme_id: uuid(3) },
].map((s) => ({ ...s, semester_id: sem1.id, semester: sem1, is_active: true }));

const extraSubjects = [
  {
    id: uuid(35),
    subject_code: 'TEST_hist_sub',
    subject_name: 'TEST_Historical_Sub',
    academic_scheme_id: uuid(34),
    semester_id: sem2.id,
    semester: sem2,
    is_active: true,
  },
  {
    id: uuid(41),
    subject_code: 'TEST_empty_sub',
    subject_name: 'TEST_Empty_Sub',
    academic_scheme_id: uuid(40),
    semester_id: sem1.id,
    semester: sem1,
    is_active: true,
  },
  {
    id: uuid(206),
    subject_code: 'TEST_aff_sub',
    subject_name: 'TEST_Aff_Sub',
    academic_scheme_id: uuid(205),
    semester_id: sem1.id,
    semester: sem1,
    is_active: true,
  },
  {
    id: uuid(305),
    subject_code: 'TEST_empty_inst_sub',
    subject_name: 'TEST_Empty_Inst_Sub',
    academic_scheme_id: uuid(304),
    semester_id: sem1.id,
    semester: sem1,
    is_active: true,
  },
  {
    id: uuid(235),
    subject_code: 'TEST_orphan_sub',
    subject_name: 'TEST_Orphan_Sub',
    academic_scheme_id: uuid(234),
    semester_id: sem1.id,
    semester: sem1,
    is_active: true,
  },
];

const subjects = [...pro9Subjects, ...extraSubjects].map(subject => ({
  ...subject,
  semester: { ...subject.semester, academic_scheme_id: subject.academic_scheme_id },
}));

const visibleIds = new Set([
  uuid(102), uuid(190),
  uuid(100),
  uuid(101),
  uuid(104),
  uuid(106),
  uuid(108),
  uuid(109),
  uuid(110),
  uuid(111),
  uuid(112),
  uuid(113),
  uuid(114),
  uuid(115),
  uuid(135),
  uuid(191),
]);

const papers = [
  ...pro9Subjects
    .map((s, idx) =>
      s.subject_code === 'TEST_draft'
        ? null
        : {
            id: uuid(100 + idx),
            title: `TEST_Paper_${s.subject_name}`,
            conducting_institution_id: uuid(1),
            academic_program_id: uuid(5),
            academic_scheme_id: s.academic_scheme_id || uuid(3),
            semester_id: sem1.id,
            scheme_subject_id: s.isLocal ? null : s.id,
            offering_local_subject_id: s.isLocal ? s.id : null,
            examination_year: 2025,
            examination_session: 'Nov-Dec 2025',
            file_size_bytes: 2048,
            is_published: true,
            scheme_subject: s.isLocal ? null : { subject_name: s.subject_name, subject_code: s.subject_code },
            offering_local_subject: s.isLocal ? { subject_name: s.subject_name, subject_code: s.subject_code } : null,
            examination_category: { category_code: 'semester_exam', display_name: 'TEST_Exam' },
            assessment_type: { name: 'End Sem' },
            academic_scheme: { name: 'TEST_Scheme', code: 'TS' },
            paper_variant: s.subject_code === 'TEST_private' ? 'atkt' : 'main',
            paper_student_categories:
              s.subject_code === 'TEST_private'
                ? [{ student_category: 'private' }]
                : s.subject_code === 'TEST_shared'
                  ? [{ student_category: 'regular' }, { student_category: 'private' }]
                  : [{ student_category: 'regular' }],
          }
    )
    .filter(Boolean),
  {
    id: uuid(135),
    title: 'TEST_Historical_Paper',
    conducting_institution_id: uuid(1),
    academic_program_id: uuid(32),
    academic_scheme_id: uuid(34),
    semester_id: sem2.id,
    scheme_subject_id: uuid(35),
    offering_local_subject_id: null,
    examination_year: 2020,
    examination_session: 'May 2020',
    file_size_bytes: 1024,
    is_published: true,
    scheme_subject: { subject_name: 'TEST_Historical_Sub', subject_code: 'TEST_hist_sub' },
    offering_local_subject: null,
    examination_category: { category_code: 'semester_exam', display_name: 'Annual Exam' },
    assessment_type: { name: 'Annual' },
    academic_scheme: { name: 'TEST_HistScheme', code: 'THS' },
    paper_variant: 'main',
    paper_student_categories: [{ student_category: 'regular' }],
  },
  {
    id: uuid(250),
    title: 'TEST_Internal_Aff_Paper',
    conducting_institution_id: uuid(201),
    academic_program_id: uuid(203),
    academic_scheme_id: uuid(205),
    semester_id: sem1.id,
    scheme_subject_id: uuid(206),
    offering_local_subject_id: null,
    examination_year: 2025,
    examination_session: 'Oct 2025',
    file_size_bytes: 1500,
    is_published: true,
    scheme_subject: { subject_name: 'TEST_Aff_Sub', subject_code: 'TEST_aff_sub' },
    offering_local_subject: null,
    examination_category: { category_code: 'internal_exams', display_name: 'Internal Exam' },
    assessment_type: { name: 'CIA' },
    academic_scheme: { name: 'TEST_AffScheme', code: 'TAS' },
    paper_variant: 'main',
    paper_student_categories: [{ student_category: 'regular' }],
  },
  {
    id: uuid(190),
    title: 'TEST_Mixed_Private_Normal_2023',
    conducting_institution_id: uuid(1),
    academic_program_id: uuid(5),
    academic_scheme_id: uuid(3),
    semester_id: sem1.id,
    scheme_subject_id: uuid(10),
    offering_local_subject_id: null,
    examination_year: 2023,
    examination_session: 'May 2023',
    file_size_bytes: 1200,
    is_published: true,
    scheme_subject: { subject_name: 'TEST_Normal', subject_code: 'TEST_normal' },
    offering_local_subject: null,
    examination_category: { category_code: 'semester_exam', display_name: 'TEST_Exam' },
    assessment_type: { name: 'Annual' },
    academic_scheme: { name: 'TEST_Scheme', code: 'TS' },
    paper_variant: 'atkt',
    paper_student_categories: [{ student_category: 'private' }],
  },
  {
    id: uuid(191),
    title: 'TEST_Mixed_Shared_Normal_2024',
    conducting_institution_id: uuid(1),
    academic_program_id: uuid(5),
    academic_scheme_id: uuid(3),
    semester_id: sem1.id,
    scheme_subject_id: uuid(10),
    offering_local_subject_id: null,
    examination_year: 2024,
    examination_session: 'Nov-Dec 2024',
    file_size_bytes: 1300,
    is_published: true,
    scheme_subject: { subject_name: 'TEST_Normal', subject_code: 'TEST_normal' },
    offering_local_subject: null,
    examination_category: { category_code: 'semester_exam', display_name: 'TEST_Exam' },
    assessment_type: { name: 'End Sem' },
    academic_scheme: { name: 'TEST_Scheme', code: 'TS' },
    paper_variant: 'main',
    paper_student_categories: [{ student_category: 'regular' }, { student_category: 'private' }],
  },
  {
    id: uuid(236),
    title: 'TEST_Orphan_College_Paper',
    conducting_institution_id: uuid(230),
    academic_program_id: uuid(232),
    academic_scheme_id: uuid(234),
    semester_id: sem1.id,
    scheme_subject_id: uuid(235),
    offering_local_subject_id: null,
    examination_year: 2025,
    examination_session: 'Nov-Dec 2025',
    file_size_bytes: 1400,
    is_published: true,
    scheme_subject: { subject_name: 'TEST_Orphan_Sub', subject_code: 'TEST_orphan_sub' },
    offering_local_subject: null,
    examination_category: { category_code: 'semester_exam', display_name: 'Semester Exam' },
    assessment_type: { name: 'End Sem' },
    academic_scheme: { name: 'TEST_OrphanScheme', code: 'TOS' },
    paper_variant: 'main',
    paper_student_categories: [{ student_category: 'regular' }],
  },
];

if (process.env.PRSU_TEST_SCHEMES === '1') {
  adoptions[0].uses_legacy_routes = true;
  adoptions[0].is_current = false;
  adoptions[0].batch_end = 2023;
  for (const [n, kind, key, name, category] of [
    [501, 'semester', '1', 'Semester 1', 'Semester Exam'],
    [511, 'annual_part', 'part-1', 'Part I', 'Annual Exam'],
    [521, 'coursework', 'coursework-1', 'Coursework', 'Coursework Exam'],
  ]) {
    const scheme = { id: uuid(n), name: 'TEST_' + kind, code: 'test-' + kind };
    const adoption = {
      id: uuid(n + 1), institution_course_offering_id: uuid(2), academic_scheme_id: scheme.id,
      batch_start: n === 501 ? 2024 : n === 511 ? 2018 : 2016,
      batch_end: n === 501 ? null : n === 511 ? 2021 : 2017,
      uses_legacy_routes: false, is_current: n === 501, academic_schemes: scheme,
    };
    adoptions.push(adoption);
    offerings[0].adoptions.push(adoption);
    const semester = { id: uuid(n + 2), academic_scheme_id: scheme.id, semester_number: 1,
      period_kind: kind, period_key: key, name };
    allSemesters.push(semester);
    const subject = { id: uuid(n + 3), academic_scheme_id: scheme.id, semester_id: semester.id,
      semester, subject_name: 'TEST_' + kind, subject_code: 'TEST_normal', is_active: true };
    subjects.push(subject);
    const paper = { ...papers[0], id: uuid(n + 4), academic_scheme_id: scheme.id,
      academic_scheme: scheme, semester_id: semester.id, scheme_subject_id: subject.id,
      scheme_subject: subject, assessment_type: null,
      examination_category: { category_code: kind === 'annual_part' ? 'annual_exam' : kind + '_exam', display_name: category } };
    papers.push(paper);
    visibleIds.add(paper.id);
  }
}

function parseIn(param) {
  if (!param || !param.startsWith('in.(')) return null;
  return new Set(
    param
      .slice(4, -1)
      .split(',')
      .map((s) => s.replace(/^"|"$/g, '').trim())
      .filter(Boolean)
  );
}

function parseEq(param) {
  if (!param || !param.startsWith('eq.')) return null;
  return param.slice(3);
}

globalThis.fetch = async function (input, options = {}) {
  const url = new URL(String(input?.url || input));
  if (url.origin !== 'http://127.0.0.1:65432') {
    throw new Error('Unexpected outbound fetch ' + url.origin);
  }
  const resource = url.pathname.split('/').pop();
  const mode = fs.existsSync(modePath)
    ? fs.readFileSync(modePath, 'utf8').trim()
    : String(process.env.PRO9_FIXTURE_MODE || '').trim();

  if (
    (mode === 'flag-error' && resource === 'app_settings') ||
    (mode === 'visibility-error' && resource === 'filter_visible_papers_for_institution')
  ) {
    return new Response(JSON.stringify({ message: 'TEST_failure' }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }

  const query = url.searchParams;
  fs.appendFileSync(queryLogPath, `${resource} ${url.search}\n`);

  const headersObj = new Headers(options.headers || (input && input.headers) || {});
  const single = String(headersObj.get('accept') || '').includes('pgrst.object');
  const rangeHeader = headersObj.get('range');

  let rows = [];

  if (resource === 'app_settings') {
    rows = [
      { key: 'feature_flag.previous_year_papers', value: mode === 'flag-off' ? 'false' : 'true' },
      { key: 'feature_flag.ai_paper_intelligence', value: 'false' },
    ];
  } else if (resource === 'institutions') {
    const codeEq = parseEq(query.get('code'));
    const idEq = parseEq(query.get('id'));
    const typeEq = parseEq(query.get('institution_type'));
    const typeIn = parseIn(query.get('institution_type'));
    rows = institutions.filter(
      (i) =>
        (!codeEq || i.code === codeEq) &&
        (!idEq || i.id === idEq) &&
        (!typeEq || i.institution_type === typeEq) &&
        (!typeIn || typeIn.has(i.institution_type))
    );
  } else if (resource === 'institution_relationships') {
    const parentEq = parseEq(query.get('parent_institution_id'));
    const childEq = parseEq(query.get('child_institution_id'));
    rows = relationships
      .filter(
        (r) =>
          (!parentEq || r.parent_institution_id === parentEq) &&
          (!childEq || r.child_institution_id === childEq)
      )
      .map((r) => ({
        ...r,
        child: instById.get(r.child_institution_id) || null,
        parent: instById.get(r.parent_institution_id) || null,
      }));
  } else if (resource === 'institution_course_offerings') {
    const idEq = parseEq(query.get('id'));
    const codeEq = parseEq(query.get('code'));
    const instEq = parseEq(query.get('institution_id'));
    const instIn = parseIn(query.get('institution_id'));
    rows = offerings.filter(
      (o) =>
        (!idEq || o.id === idEq) &&
        (!codeEq || o.code === codeEq) &&
        (!instEq || o.institution_id === instEq) &&
        (!instIn || instIn.has(o.institution_id))
    );
  } else if (resource === 'offering_scheme_adoptions') {
    rows = adoptions;
    if (query.get('select')?.includes('offering:')) {
      const schemeId = parseEq(query.get('academic_scheme_id'));
      const institutionId = parseEq(query.get('offering.institution_id'));
      rows = adoptions
        .filter((row) => !schemeId || row.academic_scheme_id === schemeId)
        .map((row) => ({
          ...row,
          offering: offerings.find((off) => off.id === row.institution_course_offering_id),
        }))
        .filter((row) => row.offering && (!institutionId || row.offering.institution_id === institutionId));
    }
  } else if (resource === 'semesters') {
    const schemeIn = parseIn(query.get('academic_scheme_id'));
    const semEq = parseEq(query.get('semester_number'));
    const periodKey = parseEq(query.get('period_key'));
    rows = allSemesters.filter(
      (s) =>
        (!schemeIn || schemeIn.has(s.academic_scheme_id)) &&
        (!semEq || s.semester_number === Number(semEq)) &&
        (!periodKey || s.period_key === periodKey)
    );
  } else if (resource === 'scheme_subjects') {
    const schemeIn = parseIn(query.get('academic_scheme_id'));
    const semIn = parseIn(query.get('semester_id'));
    rows = subjects.filter(
      (s) =>
        !s.isLocal &&
        (!schemeIn || schemeIn.has(s.academic_scheme_id)) &&
        (!semIn || semIn.has(s.semester_id))
    );
  } else if (resource === 'offering_local_subjects') {
    const offIn = parseIn(query.get('institution_course_offering_id'));
    const semIn = parseIn(query.get('semester_id'));
    rows = subjects.filter(
      (s) =>
        s.isLocal &&
        (!offIn || offIn.has(s.institution_course_offering_id)) &&
        (!semIn || semIn.has(s.semester_id))
    );
  } else if (resource === 'papers') {
    const idEq = parseEq(query.get('id'));
    const progEq = parseEq(query.get('academic_program_id'));
    const progIn = parseIn(query.get('academic_program_id'));
    const schemeIn = parseIn(query.get('academic_scheme_id'));
    const semIn = parseIn(query.get('semester_id'));
    const orExpr = query.get('or') || '';
    rows = papers.filter((p) => {
      if (idEq && p.id !== idEq) return false;
      if (progEq && p.academic_program_id !== progEq) return false;
      if (progIn && !progIn.has(p.academic_program_id)) return false;
      if (schemeIn && !schemeIn.has(p.academic_scheme_id)) return false;
      if (semIn && !semIn.has(p.semester_id)) return false;
      if (orExpr) {
        return (
          (p.scheme_subject_id && orExpr.includes(p.scheme_subject_id)) ||
          (p.offering_local_subject_id && orExpr.includes(p.offering_local_subject_id))
        );
      }
      return true;
    }).map((p) => ({
      ...p,
      conducting_institution: instById.get(p.conducting_institution_id),
      semester: allSemesters.find((sem) => sem.id === p.semester_id),
      academic_program: offerings.find((off) => off.academic_program_id === p.academic_program_id)?.academic_programs,
      mime_type: 'application/pdf',
      storage_bucket: 'papers',
      storage_path: p.id + '.pdf',
    }));
  } else if (resource === 'is_paper_visible_to_institution') {
    const body = JSON.parse(options.body || '{}');
    const paper = papers.find((p) => p.id === body.p_paper_id && p.is_published);
    const allowed = Boolean(paper && paper.conducting_institution_id === body.p_institution_id &&
      (visibleIds.has(paper.id) || paper.id === uuid(250) || paper.id === uuid(236)));
    return new Response(JSON.stringify(allowed), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  } else if (url.pathname.startsWith('/storage/v1/object/sign/papers/')) {
    return new Response(JSON.stringify({ signedURL: '/object/sign/papers/test.pdf?token=fixture' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  } else if (resource === 'filter_visible_papers_for_institution') {
    const body = JSON.parse(options.body || '{}');
    const instId = body.p_institution_id;
    const visible = [];
    for (const id of body.p_paper_ids || []) {
      if (instId === uuid(1)) {
        if (visibleIds.has(id)) visible.push({ paper_id: id });
      } else if (instId === uuid(201)) {
        // D1 internal exam visible ONLY to conducting TEST_aff_college (uuid(201)) and regular
        if (id === uuid(250)) visible.push({ paper_id: id });
      } else if (instId === uuid(230)) {
        // Orphaned active affiliated_college with regular published paper
        if (id === uuid(236)) visible.push({ paper_id: id });
      }
    }
    rows = visible;
  }

  if (rangeHeader && !single) {
    const match = String(rangeHeader).match(/^(\d+)-(\d+)$/);
    if (match) {
      rows = rows.slice(Number(match[1]), Number(match[2]) + 1);
    }
  }

  const data = single ? rows[0] || null : rows;
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};
