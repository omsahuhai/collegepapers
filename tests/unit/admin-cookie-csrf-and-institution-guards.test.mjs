import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCookieCsrf } from '../../lib/admin/constants.js';
import { evaluateAdminRoleMutation } from '../../lib/admin/role-guards.js';
import { evaluateInstitutionEditRisk } from '../../lib/admin/institution-guards.js';

function makeRequest(headers = {}, url = 'http://127.0.0.1:3000/api/admin/institutions') {
  return new Request(url, { headers });
}

test('verifyCookieCsrf rejects sec-fetch-site: cross-site', () => {
  const req = makeRequest({
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'cross-site',
  });
  const res = verifyCookieCsrf(req);
  assert.equal(res.ok, false);
});

test('verifyCookieCsrf rejects mismatched Origin header', () => {
  const req = makeRequest({
    host: '127.0.0.1:3000',
    origin: 'https://evil.example',
  });
  const res = verifyCookieCsrf(req);
  assert.equal(res.ok, false);
});

test('verifyCookieCsrf rejects mismatched Referer when Origin absent', () => {
  const req = makeRequest({
    host: '127.0.0.1:3000',
    referer: 'https://evil.example/form',
  });
  const res = verifyCookieCsrf(req);
  assert.equal(res.ok, false);
});

test('verifyCookieCsrf rejects invalid Origin or Referer URLs', () => {
  assert.equal(
    verifyCookieCsrf(makeRequest({ host: '127.0.0.1:3000', origin: 'not-a-url' })).ok,
    false
  );
  assert.equal(
    verifyCookieCsrf(makeRequest({ host: '127.0.0.1:3000', referer: '::bad::' })).ok,
    false
  );
});

test('verifyCookieCsrf accepts same-origin Origin and Referer against host or x-forwarded-host', () => {
  assert.equal(
    verifyCookieCsrf(
      makeRequest({
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
        'sec-fetch-site': 'same-origin',
      })
    ).ok,
    true
  );

  assert.equal(
    verifyCookieCsrf(
      makeRequest({
        host: 'internal:3000',
        'x-forwarded-host': 'collegepapers.example.com',
        referer: 'https://collegepapers.example.com/admin/institutions',
      })
    ).ok,
    true
  );

  // Direct server/curl test call with no cross-site headers
  assert.equal(
    verifyCookieCsrf(makeRequest({ host: '127.0.0.1:3000' })).ok,
    true
  );
});

test('evaluateAdminRoleMutation guards reset_password action', () => {
  const activeTarget = {
    id: 'role-2',
    user_id: 'user-2',
    role: 'institution_admin',
    institution_id: 'inst-1',
    is_active: true,
  };

  const selfReset = evaluateAdminRoleMutation({
    actorUserId: 'user-2',
    targetRow: activeTarget,
    activeSuperAdminCount: 1,
    action: 'reset_password',
  });
  assert.equal(selfReset.allowed, false);
  assert.equal(selfReset.status, 409);

  const revokedReset = evaluateAdminRoleMutation({
    actorUserId: 'user-1',
    targetRow: { ...activeTarget, is_active: false },
    activeSuperAdminCount: 1,
    action: 'reset_password',
  });
  assert.equal(revokedReset.allowed, false);
  assert.equal(revokedReset.status, 400);

  const validReset = evaluateAdminRoleMutation({
    actorUserId: 'user-1',
    targetRow: activeTarget,
    activeSuperAdminCount: 1,
    action: 'reset_password',
  });
  assert.equal(validReset.allowed, true);
});

test('evaluateInstitutionEditRisk blocks code changes and unsafe type mutations', () => {
  const univ = {
    id: 'inst-1',
    code: 'csvtu',
    institution_type: 'university',
    is_active: true,
  };

  const codeChange = evaluateInstitutionEditRisk({
    existing: univ,
    updates: { code: 'csvtu-new' },
    dependencies: { publishedPapers: 0 },
  });
  assert.equal(codeChange.allowed, false);
  assert.equal(codeChange.status, 409);

  const typeChangeWithPapers = evaluateInstitutionEditRisk({
    existing: univ,
    updates: { institution_type: 'autonomous_college' },
    dependencies: { publishedPapers: 3 },
  });
  assert.equal(typeChangeWithPapers.allowed, false);
  assert.equal(typeChangeWithPapers.status, 409);

  const typeChangeUnivWithSchemes = evaluateInstitutionEditRisk({
    existing: univ,
    updates: { institution_type: 'autonomous_college' },
    dependencies: { publishedPapers: 0, authoritySchemes: 2 },
  });
  assert.equal(typeChangeUnivWithSchemes.allowed, false);
  assert.equal(typeChangeUnivWithSchemes.status, 409);

  const typeChangeCollegeWithAff = evaluateInstitutionEditRisk({
    existing: { ...univ, institution_type: 'affiliated_college' },
    updates: { institution_type: 'autonomous_college' },
    dependencies: { publishedPapers: 0, activeChildAffiliations: 1 },
  });
  assert.equal(typeChangeCollegeWithAff.allowed, false);
  assert.equal(typeChangeCollegeWithAff.status, 409);

  const safeTypeChange = evaluateInstitutionEditRisk({
    existing: { ...univ, institution_type: 'affiliated_college' },
    updates: { institution_type: 'autonomous_college' },
    dependencies: { publishedPapers: 0, activeChildAffiliations: 0 },
  });
  assert.equal(safeTypeChange.allowed, true);
});

test('evaluateInstitutionEditRisk gates deactivating institution with published papers behind confirmation', () => {
  const existing = {
    id: 'inst-2',
    code: 'govt-science',
    institution_type: 'autonomous_college',
    is_active: true,
  };

  const unconfirmed = evaluateInstitutionEditRisk({
    existing,
    updates: { is_active: false },
    dependencies: { publishedPapers: 2 },
    confirmRiskyChange: false,
  });
  assert.equal(unconfirmed.allowed, false);
  assert.equal(unconfirmed.status, 409);
  assert.equal(unconfirmed.requiresConfirmation, true);

  const confirmed = evaluateInstitutionEditRisk({
    existing,
    updates: { is_active: false },
    dependencies: { publishedPapers: 2 },
    confirmRiskyChange: true,
  });
  assert.equal(confirmed.allowed, true);

  // Deactivating empty institution (0 published papers) remains allowed directly
  const emptyInst = evaluateInstitutionEditRisk({
    existing,
    updates: { is_active: false },
    dependencies: { publishedPapers: 0 },
    confirmRiskyChange: false,
  });
  assert.equal(emptyInst.allowed, true);
});
