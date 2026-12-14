import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRoleAccessAdminPath,
  isValidAdminRoleRecord,
} from '../../lib/admin/constants.js';
import { evaluateAdminRoleMutation } from '../../lib/admin/role-guards.js';

const SUPER_1 = '11111111-1111-4111-8111-111111111111';
const SUPER_2 = '22222222-2222-4222-8222-222222222222';
const INST_1 = '33333333-3333-4333-8333-333333333333';

test('evaluateAdminRoleMutation blocks revoking the last remaining super_admin (self and non-self)', () => {
  const targetRow = {
    id: '44444444-4444-4444-8444-444444444444',
    user_id: SUPER_1,
    role: 'super_admin',
    institution_id: null,
    is_active: true,
  };

  const selfAttempt = evaluateAdminRoleMutation({
    actorUserId: SUPER_1,
    targetRow,
    activeSuperAdminCount: 1,
    action: 'revoke',
  });
  assert.equal(selfAttempt.allowed, false);
  assert.equal(selfAttempt.status, 409);

  const otherAttempt = evaluateAdminRoleMutation({
    actorUserId: SUPER_2,
    targetRow,
    activeSuperAdminCount: 1,
    action: 'revoke',
  });
  assert.equal(otherAttempt.allowed, false);
  assert.equal(otherAttempt.status, 409);
  assert.match(otherAttempt.error, /last remaining super_admin/i);
});

test('evaluateAdminRoleMutation blocks demoting the last remaining super_admin (self and non-self)', () => {
  const targetRow = {
    id: '44444444-4444-4444-8444-444444444444',
    user_id: SUPER_1,
    role: 'super_admin',
    institution_id: null,
    is_active: true,
  };

  const selfDemote = evaluateAdminRoleMutation({
    actorUserId: SUPER_1,
    targetRow,
    activeSuperAdminCount: 1,
    action: 'update_role',
    nextRole: 'institution_admin',
    nextInstitutionId: INST_1,
  });
  assert.equal(selfDemote.allowed, false);
  assert.equal(selfDemote.status, 409);

  const otherDemote = evaluateAdminRoleMutation({
    actorUserId: SUPER_2,
    targetRow,
    activeSuperAdminCount: 1,
    action: 'update_role',
    nextRole: 'paper_editor',
    nextInstitutionId: INST_1,
  });
  assert.equal(otherDemote.allowed, false);
  assert.equal(otherDemote.status, 409);
  assert.match(otherDemote.error, /last remaining super_admin/i);
});

test('evaluateAdminRoleMutation blocks self-revoke and self-demote even when multiple super_admins exist', () => {
  const targetRow = {
    id: '44444444-4444-4444-8444-444444444444',
    user_id: SUPER_1,
    role: 'super_admin',
    institution_id: null,
    is_active: true,
  };

  assert.equal(
    evaluateAdminRoleMutation({
      actorUserId: SUPER_1,
      targetRow,
      activeSuperAdminCount: 2,
      action: 'revoke',
    }).allowed,
    false
  );

  assert.equal(
    evaluateAdminRoleMutation({
      actorUserId: SUPER_1,
      targetRow,
      activeSuperAdminCount: 2,
      action: 'update_role',
      nextRole: 'institution_admin',
      nextInstitutionId: INST_1,
    }).allowed,
    false
  );

  assert.equal(
    evaluateAdminRoleMutation({
      actorUserId: SUPER_2,
      targetRow,
      activeSuperAdminCount: 2,
      action: 'revoke',
    }).allowed,
    true
  );
});

test('canRoleAccessAdminPath enforces strict role separation across routes', () => {
  assert.equal(canRoleAccessAdminPath('super_admin', '/admin/roles'), true);
  assert.equal(canRoleAccessAdminPath('super_admin', '/admin/institutions'), true);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin'), true);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin/institutions'), true);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin/papers'), true);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin/roles'), false);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin/ai'), true);
  assert.equal(canRoleAccessAdminPath('institution_admin', '/admin/analytics'), true);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin'), true);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin/papers'), true);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin/ai'), true);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin/analytics'), true);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin/institutions'), false);
  assert.equal(canRoleAccessAdminPath('paper_editor', '/admin/roles'), false);
});

test('isValidAdminRoleRecord validates active and institution scope invariants', () => {
  assert.equal(
    isValidAdminRoleRecord({ role: 'super_admin', institution_id: null, is_active: true }),
    true
  );
  assert.equal(
    isValidAdminRoleRecord({ role: 'super_admin', institution_id: INST_1, is_active: true }),
    false
  );
  assert.equal(
    isValidAdminRoleRecord({ role: 'institution_admin', institution_id: INST_1, is_active: true }),
    true
  );
  assert.equal(
    isValidAdminRoleRecord({ role: 'institution_admin', institution_id: null, is_active: true }),
    false
  );
  assert.equal(
    isValidAdminRoleRecord({ role: 'paper_editor', institution_id: INST_1, is_active: false }),
    false
  );
});
