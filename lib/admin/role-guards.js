/**
 * Pure server-side role-mutation guard rules.
 * Kept free of 'server-only' so Node unit tests can exercise boundary cases directly.
 */
export function evaluateAdminRoleMutation({
  actorUserId,
  targetRow,
  activeSuperAdminCount,
  action,
  nextRole = null,
  nextInstitutionId = null,
}) {
  if (!targetRow) {
    return { allowed: false, status: 404, error: 'Admin role record not found.' };
  }

  const isSelf = Boolean(actorUserId && targetRow.user_id === actorUserId);

  if (action === 'revoke') {
    if (isSelf) {
      return {
        allowed: false,
        status: 409,
        error: 'You cannot revoke your own admin access.',
      };
    }
    if (!targetRow.is_active) {
      return {
        allowed: false,
        status: 400,
        error: 'This admin account is already revoked.',
      };
    }
    if (targetRow.role === 'super_admin' && activeSuperAdminCount <= 1) {
      return {
        allowed: false,
        status: 409,
        error: 'Cannot revoke the last remaining super_admin.',
      };
    }
    return { allowed: true };
  }

  if (action === 'reactivate') {
    if (targetRow.is_active) {
      return {
        allowed: false,
        status: 400,
        error: 'This admin account is already active.',
      };
    }
    return { allowed: true };
  }

  if (action === 'reset_password') {
    if (isSelf) {
      return {
        allowed: false,
        status: 409,
        error: 'Use Change Password to rotate your own password.',
      };
    }
    if (!targetRow.is_active) {
      return {
        allowed: false,
        status: 400,
        error: 'Cannot reset password for a revoked admin. Reactivate them first.',
      };
    }
    return { allowed: true };
  }

  if (action === 'update_role') {
    if (
      isSelf &&
      targetRow.role === 'super_admin' &&
      nextRole &&
      nextRole !== 'super_admin'
    ) {
      return {
        allowed: false,
        status: 409,
        error: 'You cannot demote your own super_admin role.',
      };
    }

    if (
      targetRow.role === 'super_admin' &&
      targetRow.is_active &&
      nextRole &&
      nextRole !== 'super_admin' &&
      activeSuperAdminCount <= 1
    ) {
      return {
        allowed: false,
        status: 409,
        error: 'Cannot demote the last remaining super_admin.',
      };
    }

    const normalizedNextInst = nextRole === 'super_admin' ? null : nextInstitutionId;
    const normalizedCurInst = targetRow.institution_id || null;
    if (targetRow.role === nextRole && normalizedCurInst === normalizedNextInst) {
      return {
        allowed: false,
        status: 400,
        error: 'Role and institution assignment are already set to those values.',
      };
    }

    return { allowed: true };
  }

  return { allowed: false, status: 400, error: 'Unsupported admin role action.' };
}
