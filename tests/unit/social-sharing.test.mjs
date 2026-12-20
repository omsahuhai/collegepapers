import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITE_ORIGIN,
  SOCIAL_IMAGE_VERSION,
  buildCollegesMetadata,
  buildHomeMetadata,
  buildInstitutionMetadata,
  buildOfferingMetadata,
  buildOgImageUrl,
  buildPaperSocialCard,
  buildSemesterMetadata,
  buildSubjectMetadata,
  socialInstitutionLabel,
  socialProgramLabel,
} from '../../lib/seo/shared.mjs';
import {
  buildPaperArchiveHref,
  buildPaperSharePayload,
  buildPaperShareUrl,
  decodePaperShareToken,
  encodePaperShareToken,
} from '../../lib/share.js';

test('compact paper share token encodes UUID and accepts historical private prefix', () => {
  const id = '1ff43cbc-059f-4665-8bf6-f9b8e264f18b';
  const regularToken = encodePaperShareToken(id, 'regular');
  const privateToken = `p_${regularToken}`;

  assert.match(regularToken, /^[A-Za-z0-9_-]{22}$/);
  assert.match(privateToken, /^p_[A-Za-z0-9_-]{22}$/);
  assert.deepEqual(decodePaperShareToken(regularToken), { paperId: id });
  assert.deepEqual(decodePaperShareToken(privateToken), { paperId: id });
  assert.equal(decodePaperShareToken('invalid-token'), null);
  assert.equal(encodePaperShareToken('not-a-uuid'), null);
});

test('search and social labels prefer recognizable short college and program names', () => {
  const institution = {
    id: 'inst-1',
    code: 'sagemmc',
    name: 'Swami Atmanand Government English Medium Model College, Atari',
    short_name: 'Model College, Hirapur',
    district: 'Raipur',
    state: 'Chhattisgarh',
  };
  const offering = {
    id: 'off-1',
    code: 'bca',
    display_name: 'Bachelor of Computer Applications',
    academic_programs: { name: 'Bachelor of Computer Applications', award_name: 'BCA' },
  };
  const subject = { id: 'sub-1', subject_code: 'CASC-06', subject_name: 'Data Structure' };

  assert.equal(socialInstitutionLabel(institution), 'Model College, Hirapur');
  assert.equal(socialProgramLabel(offering), 'BCA');

  const meta = buildSubjectMetadata({
    institution,
    offering,
    semesterNumber: 2,
    subject,
    safeSlug: 'CASC-06',
    category: 'regular',
    isEligible: true,
    summary: {
      regularCount: 2,
      privateCount: 0,
      totalCount: 2,
      years: ['2025', '2024'],
      examTypes: ['Main Examination'],
    },
    selectedPaper: {
      exam_type: 'Main Examination',
      examination_session: 'Nov-Dec 2024',
    },
  });

  // SEO fields use recognizable short names and retain the canonical
  assert.match(meta.title, /BCA Sem 2 Papers – Model College, Hirapur/);
  assert.match(meta.description, /Download Data Structure \(CASC-06\)/);
  assert.equal(meta.alternates.canonical, `${SITE_ORIGIN}/institutions/sagemmc/bca/2/CASC-06`);

  // Social fields stay concise and recognizable
  assert.equal(meta.openGraph.title, 'Data Structure — BCA Sem 2');
  assert.equal(meta.openGraph.description, 'Main Examination · Nov-Dec 2024 · Model College, Hirapur');
  assert.equal(meta.twitter.title, meta.openGraph.title);
  assert.equal(meta.twitter.description, meta.openGraph.description);

  const imgUrl = new URL(meta.openGraph.images[0].url);
  assert.equal(imgUrl.pathname, '/collegepapers-share.png');
  assert.equal(imgUrl.searchParams.get('v'), SOCIAL_IMAGE_VERSION);
});

test('all public hub builders separate concise OG previews from full SEO copy', () => {
  const uni = { id: 'u1', code: 'prsu', name: 'Pt. Ravishankar Shukla University', short_name: 'PRSU', district: 'Raipur', state: 'Chhattisgarh' };
  const col = { id: 'c1', code: 'sagemmc', name: 'Swami Atmanand Government Model College', short_name: 'Model College, Hirapur', district: 'Raipur', state: 'Chhattisgarh' };
  const off = { id: 'o1', code: 'bca', display_name: 'Bachelor of Computer Applications', academic_programs: { award_name: 'BCA' } };

  const home = buildHomeMetadata([uni]);
  assert.equal(home.title, 'PRSU & Raipur College Question Papers – Free PDFs');
  assert.equal(home.openGraph.title, 'CollegePapers — Real Exam Papers, Zero Clutter');
  const prayagrajHome = buildHomeMetadata([{ ...uni, district: 'Prayagraj', state: 'Uttar Pradesh' }]);
  assert.doesNotMatch(prayagrajHome.title, /Raipur|PRSU/);

  const colleges = buildCollegesMetadata(uni, { isEligible: true, collegeCount: 1, paperCount: 7, years: ['2024'] });
  assert.equal(colleges.openGraph.title, 'PRSU Affiliated Colleges — PYQs');

  const inst = buildInstitutionMetadata(col, uni, { isEligible: true, offeringCount: 2, paperCount: 7, years: ['2024'] });
  assert.equal(inst.openGraph.title, 'Model College, Hirapur — Previous Year Papers');

  const course = buildOfferingMetadata(col, off, { isEligible: true, semesterCount: 3, paperCount: 5, years: ['2024'] });
  assert.equal(course.openGraph.title, 'BCA Previous Year Papers — Model College, Hirapur');
  const commerce = buildOfferingMetadata(col, {
    display_name: 'Bachelor of Commerce',
    academic_programs: { name: 'Bachelor of Commerce', award_name: 'B.Com.' },
  }, { isEligible: true }, uni);
  assert.match(commerce.title, /^PRSU BCom Question Papers/);
  const science = buildOfferingMetadata(col, {
    display_name: 'BSc Mathematics',
    academic_programs: { name: 'Bachelor of Science', award_name: 'B.Sc.' },
  }, { isEligible: true }, uni);
  assert.match(science.title, /^PRSU BSc Mathematics Question Papers/);

  const sem = buildSemesterMetadata(col, off, 2, { isEligible: true, subjectCount: 4, paperCount: 5, years: ['2024'] });
  assert.equal(sem.openGraph.title, 'BCA Sem 2 Question Papers — Model College, Hirapur');
});

test('centralized paper share helpers build compact URLs and non-repetitive share payloads', () => {
  const paper = {
    id: '962f3b93-2b42-452c-b400-73613bbe4825',
    institution_code: 'sagemmc',
    offering_code: 'bca',
    semester_number: 2,
    subject_code: 'CASC-06',
    subject_name: 'Data Structure',
    exam_type: 'Semester Exam',
    examination_session: 'Apr-May 2025',
    examination_year: 2025,
    _category: 'regular',
  };

  const payload = buildPaperSharePayload(paper, { origin: SITE_ORIGIN });
  assert.match(payload.url, /^https:\/\/www\.collegepapers\.site\/p\/[A-Za-z0-9_-]{22}\?i=sagemmc&o=bca$/);
  assert.ok(payload.url.length < 75, `Expected short share URL, got ${payload.url.length}`);
  assert.equal(payload.title, 'Data Structure (Apr-May 2025) · CollegePapers');
  assert.equal(payload.text, 'Data Structure (Semester Exam · Apr-May 2025)');

  const legacyUrl = buildPaperShareUrl({ ...paper, _category: 'private' }, { origin: SITE_ORIGIN });
  assert.equal(legacyUrl, payload.url);
  const atktPayload = buildPaperSharePayload({ ...paper, paper_variant: 'atkt' }, { origin: SITE_ORIGIN });
  assert.match(atktPayload.text, /ATKT Semester Exam/);

  const archiveHref = buildPaperArchiveHref(paper, { includePaperRef: true });
  assert.equal(
    archiveHref,
    '/institutions/sagemmc/bca/2/CASC-06?type=Semester+Exam&year=2025&p=962f3b93'
  );

  const ogUrl = buildOgImageUrl({ kind: 'site' });
  assert.equal(ogUrl, `${SITE_ORIGIN}/collegepapers-share.png?v=${SOCIAL_IMAGE_VERSION}`);
  const socialCard = buildPaperSocialCard({
    institution: { short_name: 'Model College, Hirapur' },
    offering: { academic_programs: { award_name: 'BCA' } },
    semesterNumber: 2,
    subjectName: 'Data Structure',
    examType: 'Semester Exam',
    sessionLabel: 'Apr-May 2025',
  });
  assert.equal(socialCard.title, 'Data Structure — BCA Sem 2');
  assert.equal(socialCard.image.url, `${SITE_ORIGIN}/collegepapers-share.png?v=${SOCIAL_IMAGE_VERSION}`);
});
