import test from 'node:test';
import assert from 'node:assert/strict';
import { academicPath, findSubject, isPublicSearchHost, pageMetadata, safeSubjectSlug } from '../../lib/seo/shared.mjs';

test('search indexing requires a canonical authority and confirmed production', () => {
  const cases = [
    ['www.collegepapers.site', {VERCEL_ENV:'production'}, true],
    ['WWW.COLLEGEPAPERS.SITE', {VERCEL_ENV:'production'}, true],
    ['www.collegepapers.site:443', {VERCEL_ENV:'production'}, true],
    ['www.collegepapers.site', {VERCEL_ENV:'preview',NEXT_PUBLIC_COLLEGEPAPERS_ENV:'production'}, false],
    ['www.collegepapers.site', {VERCEL_ENV:'production',NEXT_PUBLIC_COLLEGEPAPERS_ENV:'development'}, false],
    ['www.collegepapers.site', {NODE_ENV:'production'}, false],
    ['collegepapers.site', {VERCEL_ENV:'production'}, false],
    ['preview.vercel.app', {VERCEL_ENV:'production'}, false],
    ['www.collegepapers.site.evil.example', {VERCEL_ENV:'production'}, false],
    ['www.collegepapers.site:80', {VERCEL_ENV:'production'}, false],
  ];
  for (const [host, env, expected] of cases) assert.equal(isPublicSearchHost(host, env), expected, host + JSON.stringify(env));
});

test('canonical paths and metadata encode verified labels once', () => {
  const subject = {subject_code:'TEST_100%',subject_name:'TEST_हि',semester:{semester_number:1}};
  const offering = {subjects:[subject]};
  const path = academicPath('TEST_college','TEST_course', '01',subject);
  assert.equal(path, '/institutions/TEST_college/TEST_course/1/TEST_100%25');
  assert.equal(findSubject(offering,1,'TEST_100%'),subject);
  const meta = pageMetadata('TEST title','TEST description',path);
  assert.equal(meta.alternates.canonical, 'https://www.collegepapers.site'+path);
  assert.equal(meta.openGraph.url,meta.alternates.canonical);
  assert.equal(meta.twitter.title,meta.title);
});

test('dot codes use only unambiguous safe name fallbacks', () => {
  const sem = {semester_number: 1};
  const named = {id:'named',subject_code:'.',subject_name:'TEST_DotSafe',semester:sem};
  const onlyDots = {id:'dot-only',subject_code:'..',subject_name:'..',semester:sem};
  const existing = {id:'existing',subject_code:'TEST_collision',subject_name:'TEST_Existing',semester:sem};
  const collision = {id:'collision',subject_code:'.',subject_name:'TEST_collision',semester:sem};
  const offering = {subjects:[named,onlyDots,existing,collision]};
  assert.equal(safeSubjectSlug(offering,1,named),'TEST_DotSafe');
  assert.equal(safeSubjectSlug(offering,1,onlyDots),null);
  assert.equal(safeSubjectSlug(offering,1,collision),null);
  assert.equal(findSubject(offering,1,'TEST_DotSafe'),named);
});
