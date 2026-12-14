const path = require('node:path');
const fs = require('node:fs');
const runDir = process.env.PRO9_TEST_RUN_DIR || '/tmp';
const modePath = path.join(runDir, 'pro9-fixture-mode');
const queryLogPath = path.join(runDir, 'pro9-fixture-queries.log');
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const institution = {id:uuid(1),code:'TEST_college',name:'TEST_College <example>',short_name:'TEST_C',institution_type:'autonomous_college',is_active:true};
const scheme = uuid(3), semester = uuid(4), offeringId = uuid(2);
const offering = {id:offeringId, code:'TEST_program', display_name:'TEST_Programme', is_active:true, academic_program_id:uuid(5), academic_programs:{name:'TEST_Programme'}, adoptions:[{academic_scheme_id:scheme,is_current:true}]};
const subjects = [
  {id:uuid(10),subject_code:'TEST_normal',subject_name:'TEST_Normal',academic_scheme_id:scheme},
  {id:uuid(11),subject_code:'TEST_100%',subject_name:'TEST_Percent',academic_scheme_id:scheme},
  {id:uuid(12),subject_code:'TEST_private',subject_name:'TEST_Private',academic_scheme_id:scheme},
  {id:uuid(13),subject_code:'TEST_hidden',subject_name:'TEST_Hidden',academic_scheme_id:scheme},
  {id:uuid(14),subject_code:'TEST_local',subject_name:'TEST_Local',academic_scheme_id:scheme,isLocal:true},
  {id:uuid(15),subject_code:'TEST_draft',subject_name:'TEST_Draft',academic_scheme_id:scheme},
  {id:uuid(16),subject_code:null,subject_name:'TEST_हिन्दी',academic_scheme_id:scheme},
  {id:uuid(17),subject_code:'TEST_normal',subject_name:'TEST_Normal duplicate',academic_scheme_id:scheme},
  {id:uuid(18),subject_code:'TEST_%20',subject_name:'TEST_Encoded',academic_scheme_id:scheme},
  {id:uuid(19),subject_code:'.',subject_name:'TEST_DotSafe',academic_scheme_id:scheme},
  {id:uuid(20),subject_code:'..',subject_name:'..',academic_scheme_id:scheme},
  {id:uuid(21),subject_code:'.',subject_name:'TEST_collision',academic_scheme_id:scheme},
  {id:uuid(22),subject_code:'TEST_pair_A',subject_name:'TEST_SameLabel',academic_scheme_id:scheme},
  {id:uuid(23),subject_code:'TEST_pair_B',subject_name:'TEST_SameLabel',academic_scheme_id:scheme},
  {id:uuid(24),subject_code:'TEST_collision',subject_name:'TEST_AExisting',academic_scheme_id:scheme},
].map(s=>({...s, semester_id:semester, semester:{id:semester,semester_number:1}, is_active:true}));
globalThis.fetch = async function(input, options = {}) {
  const url = new URL(String(input?.url || input));
  if (url.origin !== 'http://127.0.0.1:65432') throw new Error('Unexpected outbound fetch ' + url.origin);
  const resource = url.pathname.split('/').pop();
  const mode = fs.existsSync(modePath) ? fs.readFileSync(modePath,'utf8').trim() : '';
  if ((mode === 'flag-error' && resource === 'app_settings') || (mode === 'visibility-error' && resource === 'filter_visible_papers_for_institution')) return new Response(JSON.stringify({message:'TEST_failure'}), {status:503, headers:{'content-type':'application/json'}});
  const query = url.searchParams;
  fs.appendFileSync(queryLogPath, resource+' '+url.search+'\n');
  const single = String(options.headers?.get?.('accept') || options.headers?.Accept || '').includes('pgrst.object');
  let rows = [];
  if (resource === 'app_settings') rows = [
    {key:'feature_flag.previous_year_papers',value:mode === 'flag-off' ? 'false' : 'true'},
    {key:'feature_flag.ai_paper_intelligence',value:'false'}
  ];
  if (resource === 'institutions') {
    const code = query.get('code');
    const id = query.get('id');
    rows = (!code || code === 'eq.'+institution.code) && (!id || id === 'eq.'+institution.id) ? [institution] : [];
  }
  if (resource === 'institution_relationships') rows = [];
  if (resource === 'institution_course_offerings') {
    rows = (!query.get('id') || query.get('id') === 'eq.'+offeringId) &&
      (!query.get('code') || query.get('code') === 'eq.'+offering.code) ? [offering] : [];
  }
  if (resource === 'semesters') rows = [{id:semester}];
  if (resource === 'scheme_subjects') rows = subjects.filter(subject=>!subject.isLocal);
  if (resource === 'offering_local_subjects') rows = subjects.filter(subject=>subject.isLocal).map(subject=>({...subject,institution_course_offering_id:offeringId}));
  if (resource === 'papers') {
    const subject = subjects.find(s => (query.get('or')||'').includes(s.id));
    rows = subject && subject.subject_code !== 'TEST_draft' ? [{id:uuid(100 + subjects.indexOf(subject)),is_published:true,examination_year:2025,
      scheme_subject:{subject_name:subject.subject_name,subject_code:subject.subject_code},
      examination_category:{display_name:'TEST_Exam'}}] : [];
  }
  if (resource === 'filter_visible_papers_for_institution') {
    const body = JSON.parse(options.body || '{}');
    rows = body.p_paper_ids.filter(id => id === uuid(100) || id === uuid(101) || id === uuid(104) || id === uuid(106) || id === uuid(108) || id === uuid(109) || id === uuid(110) || id === uuid(111) || id === uuid(112) || id === uuid(113) || id === uuid(114) || (id === uuid(102) && body.p_student_category === 'private')).map(paper_id=>({paper_id}));
  }
  const data = single ? (rows[0] || null) : rows;
  return new Response(JSON.stringify(data), {status:200,headers:{'content-type':'application/json'}});
};
