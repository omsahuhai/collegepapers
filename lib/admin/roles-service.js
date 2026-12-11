import 'server-only';
import crypto from 'node:crypto';
import { supabase } from '../supabase.js';
import { writeAdminAuditLog } from './audit.js';
import { VALID_ADMIN_ROLES } from './constants.js';
import { evaluateAdminRoleMutation } from './role-guards.js';
import { invalidateAdminSessionCache } from './session.js';

const SUPER_ADMIN_CONFIRMATION_PHRASE = 'GRANT SUPER ADMIN';

function generateTemporaryPassword(length = 16) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ];
  for (let i = chars.length; i < length; i += 1) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

async function listAllAuthUsersMap() {
  const map = new Map();
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed loading Supabase users: ${error.message}`);
    }
    const users = data?.users || [];
    for (const u of users) {
      map.set(u.id, {
        id: u.id,
        email: u.email || '',
        mustChangePassword: Boolean(u.app_metadata?.must_change_password),
      });
    }
    if (users.length < perPage) break;
    page += 1;
  }

  return map;
}

async function findAuthUserByEmail(email) {
  const normalized = email.trim().toLowerCase();
  const map = await listAllAuthUsersMap();
  for (const user of map.values()) {
    if (user.email.toLowerCase() === normalized) {
      return user;
    }
  }
  return null;
}

function enrichAdminRow(row, usersMap) {
  const userInfo = usersMap.get(row.user_id) || null;
  const creatorInfo = row.created_by ? usersMap.get(row.created_by) || null : null;
  const revokerInfo = row.revoked_by ? usersMap.get(row.revoked_by) || null : null;

  return {
    id: row.id,
    user_id: row.user_id,
    email: userInfo?.email || 'Unknown user',
    must_change_password: userInfo?.mustChangePassword || false,
    role: row.role,
    institution_id: row.institution_id || null,
    institution: row.institution || null,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    created_by: row.created_by || null,
    created_by_email: creatorInfo?.email || null,
    revoked_at: row.revoked_at || null,
    revoked_by: row.revoked_by || null,
    revoked_by_email: revokerInfo?.email || null,
    updated_at: row.updated_at,
  };
}

export async function listAdminsAndInstitutions() {
  const [{ data: roleRows, error: rolesErr }, { data: institutions, error: instErr }, usersMap] =
    await Promise.all([
      supabase
        .from('admin_roles')
        .select(
          'id, user_id, role, institution_id, is_active, created_at, created_by, revoked_at, revoked_by, updated_at, institution:institutions(id, code, name, institution_type)'
        )
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('institutions')
        .select('id, code, name, institution_type, is_active')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      listAllAuthUsersMap(),
    ]);

  if (rolesErr) {
    throw new Error(`Failed loading admin roles: ${rolesErr.message}`);
  }
  if (instErr) {
    throw new Error(`Failed loading institutions: ${instErr.message}`);
  }

  const admins = (roleRows || []).map((row) => enrichAdminRow(row, usersMap));
  return {
    admins,
    institutions: institutions || [],
  };
}

async function validateRoleAndInstitution({
  role,
  institutionId,
  confirmSuperAdmin,
  confirmationPhrase,
  requireSuperConfirmation,
}) {
  if (!VALID_ADMIN_ROLES.includes(role)) {
    return { ok: false, status: 400, error: 'Invalid admin role selected.' };
  }

  if (role === 'super_admin') {
    if (institutionId) {
      return {
        ok: false,
        status: 400,
        error: 'super_admin has global access and must not be scoped to an institution.',
      };
    }
    if (requireSuperConfirmation) {
      if (
        confirmSuperAdmin !== true ||
        (confirmationPhrase || '').trim() !== SUPER_ADMIN_CONFIRMATION_PHRASE
      ) {
        return {
          ok: false,
          status: 400,
          error: `Creating or promoting a super_admin requires confirming the checkbox and typing "${SUPER_ADMIN_CONFIRMATION_PHRASE}".`,
        };
      }
    }
    return { ok: true, institutionId: null, institution: null };
  }

  if (!institutionId) {
    return {
      ok: false,
      status: 400,
      error: `${role} must be scoped to an institution.`,
    };
  }

  const { data: inst, error: instErr } = await supabase
    .from('institutions')
    .select('id, code, name, institution_type, is_active')
    .eq('id', institutionId)
    .maybeSingle();

  if (instErr) {
    return { ok: false, status: 500, error: 'Failed validating selected institution.' };
  }
  if (!inst) {
    return { ok: false, status: 400, error: 'Selected institution does not exist.' };
  }
  if (!inst.is_active) {
    return {
      ok: false,
      status: 400,
      error: 'Selected institution is inactive and cannot receive new admin assignments.',
    };
  }

  return { ok: true, institutionId: inst.id, institution: inst };
}

export async function inviteAdmin({
  actorUserId,
  email,
  role,
  institutionId = null,
  confirmSuperAdmin = false,
  confirmationPhrase = '',
}) {
  const normalizedEmail = email.trim().toLowerCase();
  const scopeValidation = await validateRoleAndInstitution({
    role,
    institutionId: institutionId || null,
    confirmSuperAdmin,
    confirmationPhrase,
    requireSuperConfirmation: true,
  });
  if (!scopeValidation.ok) {
    return scopeValidation;
  }

  const existingUser = await findAuthUserByEmail(normalizedEmail);
  let targetUserId = existingUser?.id || null;
  let temporaryPassword = null;
  let accountCreated = false;

  if (existingUser) {
    const { data: existingRole, error: existRoleErr } = await supabase
      .from('admin_roles')
      .select('id, is_active')
      .eq('user_id', existingUser.id)
      .maybeSingle();

    if (existRoleErr) {
      return { ok: false, status: 500, error: 'Failed checking existing admin assignment.' };
    }
    if (existingRole) {
      return {
        ok: false,
        status: 409,
        error: existingRole.is_active
          ? 'An active admin account already exists for this email.'
          : 'A revoked admin record already exists for this email. Reactivate it from the list below.',
      };
    }
  } else {
    temporaryPassword = generateTemporaryPassword(16);
    const { data: createdUser, error: createErr } =
      await supabase.auth.admin.createUser({
        email: normalizedEmail,
        password: temporaryPassword,
        email_confirm: true,
        app_metadata: { must_change_password: true },
      });

    if (createErr || !createdUser?.user?.id) {
      return {
        ok: false,
        status: 500,
        error: `Failed creating auth account: ${createErr?.message || 'unknown error'}`,
      };
    }
    targetUserId = createdUser.user.id;
    accountCreated = true;
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('admin_roles')
    .insert({
      user_id: targetUserId,
      role,
      institution_id: scopeValidation.institutionId,
      created_by: actorUserId,
      is_active: true,
    })
    .select(
      'id, user_id, role, institution_id, is_active, created_at, created_by, revoked_at, revoked_by, updated_at, institution:institutions(id, code, name, institution_type)'
    )
    .single();

  if (insertErr || !inserted) {
    if (accountCreated && targetUserId) {
      await supabase.auth.admin.deleteUser(targetUserId).catch(() => {});
    }
    const status = insertErr?.code === '23505' ? 409 : 400;
    return {
      ok: false,
      status,
      error: insertErr?.message || 'Failed creating admin role assignment.',
    };
  }

  await writeAdminAuditLog({
    actorUserId,
    institutionId: inserted.institution_id,
    action: 'ADMIN_INVITED',
    entityType: 'admin_roles',
    entityId: inserted.id,
    beforeData: null,
    afterData: {
      user_id: inserted.user_id,
      email: normalizedEmail,
      role: inserted.role,
      institution_id: inserted.institution_id,
      is_active: true,
      account_created: accountCreated,
    },
  });

  const usersMap = await listAllAuthUsersMap();
  return {
    ok: true,
    status: 201,
    admin: enrichAdminRow(inserted, usersMap),
    temporaryPassword,
    accountCreated,
  };
}

export async function updateAdminRoleAssignment({
  actorUserId,
  roleId,
  action,
  role = null,
  institutionId = null,
  confirmSuperAdmin = false,
  confirmationPhrase = '',
}) {
  const { data: existing, error: fetchErr } = await supabase
    .from('admin_roles')
    .select(
      'id, user_id, role, institution_id, is_active, created_at, created_by, revoked_at, revoked_by, updated_at'
    )
    .eq('id', roleId)
    .maybeSingle();

  if (fetchErr) {
    return { ok: false, status: 500, error: 'Failed loading admin role record.' };
  }

  if (!existing) {
    return { ok: false, status: 404, error: 'Admin role record not found.' };
  }

  let validatedScope = { institutionId: existing.institution_id };
  if (action === 'update_role') {
    const requireSuperConfirmation =
      role === 'super_admin' && existing.role !== 'super_admin';
    validatedScope = await validateRoleAndInstitution({
      role,
      institutionId: institutionId || null,
      confirmSuperAdmin,
      confirmationPhrase,
      requireSuperConfirmation,
    });
    if (!validatedScope.ok) {
      return validatedScope;
    }
  }

  const { count: activeSuperAdminCount, error: countErr } = await supabase
    .from('admin_roles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'super_admin')
    .eq('is_active', true);

  if (countErr) {
    return { ok: false, status: 500, error: 'Failed verifying active super_admin count.' };
  }

  const guard = evaluateAdminRoleMutation({
    actorUserId,
    targetRow: existing,
    activeSuperAdminCount: activeSuperAdminCount ?? 0,
    action,
    nextRole: role,
    nextInstitutionId: validatedScope.institutionId,
  });

  if (!guard.allowed) {
    return { ok: false, status: guard.status, error: guard.error };
  }

  const now = new Date().toISOString();

  if (action === 'reset_password') {
    const temporaryPassword = generateTemporaryPassword(16);
    const { data: userLookup, error: lookupErr } =
      await supabase.auth.admin.getUserById(existing.user_id);

    if (lookupErr || !userLookup?.user) {
      return {
        ok: false,
        status: 404,
        error: 'Target auth user not found.',
      };
    }

    const existingMeta = userLookup.user.app_metadata || {};
    const { error: resetErr } = await supabase.auth.admin.updateUserById(
      existing.user_id,
      {
        password: temporaryPassword,
        email_confirm: true,
        app_metadata: {
          ...existingMeta,
          must_change_password: true,
        },
      }
    );

    if (resetErr) {
      return {
        ok: false,
        status: 500,
        error: `Failed resetting temporary password: ${resetErr.message}`,
      };
    }

    invalidateAdminSessionCache({ userId: existing.user_id });
    const { error: revokeSessErr } = await supabase.rpc('revoke_user_auth_sessions', {
      p_user_id: existing.user_id,
    });
    if (revokeSessErr) {
      console.error('Failed revoking user auth sessions on password reset:', revokeSessErr.message);
      return {
        ok: false,
        status: 500,
        error: 'Password reset, but active session revocation failed.',
      };
    }

    await writeAdminAuditLog({
      actorUserId,
      institutionId: existing.institution_id,
      action: 'ADMIN_PASSWORD_RESET',
      entityType: 'admin_roles',
      entityId: existing.id,
      beforeData: {
        user_id: existing.user_id,
        must_change_password: Boolean(existingMeta.must_change_password),
      },
      afterData: {
        user_id: existing.user_id,
        must_change_password: true,
        sessions_revoked: true,
      },
    });

    const usersMap = await listAllAuthUsersMap();
    const { data: refreshedRow } = await supabase
      .from('admin_roles')
      .select(
        'id, user_id, role, institution_id, is_active, created_at, created_by, revoked_at, revoked_by, updated_at, institution:institutions(id, code, name, institution_type)'
      )
      .eq('id', roleId)
      .single();

    return {
      ok: true,
      status: 200,
      admin: enrichAdminRow(refreshedRow || existing, usersMap),
      temporaryPassword,
    };
  }

  let updatePatch;
  let auditAction;

  if (action === 'revoke') {
    updatePatch = {
      is_active: false,
      revoked_at: now,
      revoked_by: actorUserId,
    };
    auditAction = 'ADMIN_REVOKED';
  } else if (action === 'reactivate') {
    updatePatch = {
      is_active: true,
      revoked_at: null,
      revoked_by: null,
    };
    auditAction = 'ADMIN_REACTIVATED';
  } else {
    updatePatch = {
      role,
      institution_id: validatedScope.institutionId,
    };
    auditAction = 'ADMIN_ROLE_UPDATED';
  }

  const { data: updated, error: updateErr } = await supabase
    .from('admin_roles')
    .update(updatePatch)
    .eq('id', roleId)
    .select(
      'id, user_id, role, institution_id, is_active, created_at, created_by, revoked_at, revoked_by, updated_at, institution:institutions(id, code, name, institution_type)'
    )
    .single();

  if (updateErr || !updated) {
    const isLastSuper = updateErr?.message?.includes('last active super_admin');
    return {
      ok: false,
      status: isLastSuper ? 409 : 400,
      error: updateErr?.message || 'Failed updating admin role.',
    };
  }

  if (action === 'revoke' || (action === 'update_role' && existing.user_id !== actorUserId)) {
    invalidateAdminSessionCache({ userId: existing.user_id });
    const { error: revokeSessErr } = await supabase.rpc('revoke_user_auth_sessions', {
      p_user_id: existing.user_id,
    });
    if (revokeSessErr) {
      console.error('Failed revoking user auth sessions:', revokeSessErr.message);
      return {
        ok: false,
        status: 500,
        error: 'Role updated, but active session revocation failed.',
      };
    }
  }

  await writeAdminAuditLog({
    actorUserId,
    institutionId: updated.institution_id ?? existing.institution_id,
    action: auditAction,
    entityType: 'admin_roles',
    entityId: updated.id,
    beforeData: {
      user_id: existing.user_id,
      role: existing.role,
      institution_id: existing.institution_id,
      is_active: existing.is_active,
      revoked_at: existing.revoked_at,
    },
    afterData: {
      user_id: updated.user_id,
      role: updated.role,
      institution_id: updated.institution_id,
      is_active: updated.is_active,
      revoked_at: updated.revoked_at,
    },
  });

  const usersMap = await listAllAuthUsersMap();
  return {
    ok: true,
    status: 200,
    admin: enrichAdminRow(updated, usersMap),
  };
}
