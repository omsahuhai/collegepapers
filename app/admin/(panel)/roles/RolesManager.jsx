'use client';

import React, { useMemo, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  institution_admin: 'Institution Admin',
  paper_editor: 'Paper Editor',
};

const ROLE_HELPERS = {
  institution_admin:
    'Scoped to one institution. Can manage that institution’s offerings, local subjects, assessment types, and papers, but cannot view other institutions or manage admins.',
  paper_editor:
    'Scoped to one institution. Can upload and manage papers for that institution, but cannot edit academic structure or manage admins.',
  super_admin:
    'Unrestricted global access across all institutions, structures, papers, and administrator management.',
};

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function RolesManager({
  initialAdmins = [],
  institutions = [],
  currentUserId,
}) {
  const [admins, setAdmins] = useState(initialAdmins);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('institution_admin');
  const [institutionId, setInstitutionId] = useState(
    institutions[0]?.id || ''
  );
  const [confirmSuperAdmin, setConfirmSuperAdmin] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState('');

  const [isInviting, setIsInviting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [issuedCredential, setIssuedCredential] = useState(null);
  const [copied, setCopied] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editRole, setEditRole] = useState('institution_admin');
  const [editInstitutionId, setEditInstitutionId] = useState('');
  const [editConfirmSuper, setEditConfirmSuper] = useState(false);
  const [editPhrase, setEditPhrase] = useState('');

  const [confirmRevokeId, setConfirmRevokeId] = useState(null);
  const [confirmResetId, setConfirmResetId] = useState(null);
  const [busyRowId, setBusyRowId] = useState(null);

  const stats = useMemo(() => {
    const active = admins.filter((a) => a.is_active);
    const revoked = admins.filter((a) => !a.is_active);
    const activeSupers = active.filter((a) => a.role === 'super_admin');
    return {
      total: admins.length,
      active: active.length,
      revoked: revoked.length,
      activeSupers: activeSupers.length,
    };
  }, [admins]);

  async function refreshList() {
    const res = await fetch('/api/admin/roles', { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.admins)) {
      setAdmins(data.admins);
    }
  }

  async function handleInvite(event) {
    event.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setCopied(false);
    setIsInviting(true);

    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          role,
          institution_id: role === 'super_admin' ? null : institutionId || null,
          confirm_super_admin: role === 'super_admin' ? confirmSuperAdmin : false,
          confirmation_phrase: role === 'super_admin' ? confirmationPhrase : '',
        }),
      });
      const payload = await res.json().catch(() => ({}));

      if (!res.ok) {
        setErrorMsg(payload.error || 'Unable to invite administrator.');
        setIsInviting(false);
        return;
      }

      setEmail('');
      setConfirmSuperAdmin(false);
      setConfirmationPhrase('');

      if (payload.temporaryPassword) {
        setIssuedCredential({
          mode: 'invite',
          email: payload.admin.email,
          role: payload.admin.role,
          password: payload.temporaryPassword,
        });
      } else {
        setSuccessMsg(
          `Granted ${ROLE_LABELS[payload.admin.role]} access to existing account ${payload.admin.email}.`
        );
      }

      await refreshList();
    } catch {
      setErrorMsg('Network error while inviting administrator.');
    } finally {
      setIsInviting(false);
    }
  }

  function startEdit(admin) {
    setErrorMsg('');
    setSuccessMsg('');
    setConfirmRevokeId(null);
    setConfirmResetId(null);
    setEditingId(admin.id);
    setEditRole(admin.role);
    setEditInstitutionId(
      admin.institution_id || institutions[0]?.id || ''
    );
    setEditConfirmSuper(false);
    setEditPhrase('');
  }

  async function submitEdit(admin) {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyRowId(admin.id);

    try {
      const res = await fetch(`/api/admin/roles/${admin.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_role',
          role: editRole,
          institution_id:
            editRole === 'super_admin' ? null : editInstitutionId || null,
          confirm_super_admin:
            editRole === 'super_admin' && admin.role !== 'super_admin'
              ? editConfirmSuper
              : false,
          confirmation_phrase:
            editRole === 'super_admin' && admin.role !== 'super_admin'
              ? editPhrase
              : '',
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(payload.error || 'Failed updating role assignment.');
        return;
      }

      setEditingId(null);
      setSuccessMsg(`Updated role assignment for ${admin.email}.`);
      await refreshList();
    } catch {
      setErrorMsg('Network error while updating role.');
    } finally {
      setBusyRowId(null);
    }
  }

  async function submitStatusAction(admin, action) {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyRowId(admin.id);

    try {
      const res = await fetch(`/api/admin/roles/${admin.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(payload.error || `Failed to ${action} admin.`);
        return;
      }

      setConfirmRevokeId(null);
      setConfirmResetId(null);
      setCopied(false);

      if (action === 'reset_password' && payload.temporaryPassword) {
        setIssuedCredential({
          mode: 'reset',
          email: admin.email,
          role: admin.role,
          password: payload.temporaryPassword,
        });
        setSuccessMsg(
          `Password reset and active sessions revoked for ${admin.email}.`
        );
      } else {
        setSuccessMsg(
          action === 'revoke'
            ? `Revoked access and invalidated active sessions for ${admin.email}.`
            : `Reactivated admin access for ${admin.email}.`
        );
      }
      await refreshList();
    } catch {
      setErrorMsg(`Network error during ${action}.`);
    } finally {
      setBusyRowId(null);
    }
  }

  async function copyPassword() {
    if (!issuedCredential?.password) return;
    try {
      await navigator.clipboard.writeText(issuedCredential.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <section className={styles.heroCard} aria-labelledby="roles-heading">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Super Admin Only · Task 8.2
            </span>
            <h1 id="roles-heading" className={styles.heroTitle}>
              Admins &amp; Roles Management
            </h1>
          </div>
          <span className={styles.scopePill}>All Actions Audit-Logged</span>
        </div>
        <p className={styles.heroDesc}>
          Invite trusted helpers, scope institution access, update roles, or
          immediately revoke active sessions. Public sign-up remains disabled.
        </p>
      </section>

      <section className={styles.statsRow} aria-label="Administrator summary">
        <div className={styles.statCard}>
          <span className={styles.statValue}>{stats.total}</span>
          <span className={styles.statCaption}>Total Records</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{stats.active}</span>
          <span className={styles.statCaption}>Active Admins</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{stats.revoked}</span>
          <span className={styles.statCaption}>Revoked</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statValue}>{stats.activeSupers}</span>
          <span className={styles.statCaption}>Active Super Admins</span>
        </div>
      </section>

      {issuedCredential ? (
        <section
          className={styles.secretBanner}
          role="status"
          aria-live="polite"
        >
          <div className={styles.secretBannerTop}>
            <span className={styles.secretTitle}>
              {issuedCredential.mode === 'reset'
                ? 'Password Reset — New Temporary Password (Shown Once Only)'
                : 'Admin Created — Temporary Password (Shown Once Only)'}
            </span>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => setIssuedCredential(null)}
            >
              I&apos;ve Saved It · Dismiss
            </button>
          </div>
          <p className={styles.metaSubtext}>
            Share this temporary password securely with{' '}
            <strong>{issuedCredential.email}</strong> (
            {ROLE_LABELS[issuedCredential.role]}). They will be forced to set a
            new personal password immediately upon first sign-in.
          </p>
          <div className={styles.secretValueRow}>
            <code className={styles.secretCode}>
              {issuedCredential.password}
            </code>
            <button
              type="button"
              className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
              onClick={copyPassword}
            >
              {copied ? 'Copied' : 'Copy Password'}
            </button>
          </div>
        </section>
      ) : null}

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {successMsg ? (
        <div className={styles.alertSuccess} role="status">
          <span>{successMsg}</span>
        </div>
      ) : null}

      <section
        className={styles.panelCard}
        aria-labelledby="invite-admin-heading"
      >
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="invite-admin-heading" className={styles.panelCardTitle}>
              Invite Administrator
            </h2>
            <p className={styles.panelCardSubtitle}>
              Creates an admin account immediately with a one-time temporary
              password and mandatory first-login password change.
            </p>
          </div>
        </div>

        <form className={styles.form} onSubmit={handleInvite}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="invite-email">
                Email Address
              </label>
              <input
                id="invite-email"
                type="email"
                className={styles.input}
                placeholder="helper@collegepapers.site"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isInviting}
                required
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="invite-role">
                Role
              </label>
              <select
                id="invite-role"
                className={styles.selectInput}
                value={role}
                onChange={(e) => {
                  const next = e.target.value;
                  setRole(next);
                  if (next !== 'super_admin') {
                    setConfirmSuperAdmin(false);
                    setConfirmationPhrase('');
                  }
                }}
                disabled={isInviting}
              >
                <option value="institution_admin">Institution Admin</option>
                <option value="paper_editor">Paper Editor</option>
                <option value="super_admin">Super Admin (Unrestricted)</option>
              </select>
            </div>

            {role !== 'super_admin' ? (
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="invite-institution">
                  Scoped Institution
                </label>
                <select
                  id="invite-institution"
                  className={styles.selectInput}
                  value={institutionId}
                  onChange={(e) => setInstitutionId(e.target.value)}
                  disabled={isInviting || institutions.length === 0}
                  required
                >
                  {institutions.length === 0 ? (
                    <option value="">No active institutions available</option>
                  ) : (
                    institutions.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.name} ({inst.code})
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : null}
          </div>

          <p className={styles.metaSubtext}>{ROLE_HELPERS[role]}</p>

          {role === 'super_admin' ? (
            <div className={styles.superConfirmBox}>
              <span className={styles.superConfirmTitle}>
                High-Privilege Confirmation Required for Super Admin
              </span>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={confirmSuperAdmin}
                  onChange={(e) => setConfirmSuperAdmin(e.target.checked)}
                  disabled={isInviting}
                />
                <span>
                  I understand Super Admin grants unrestricted access to all
                  institutions, data, and administrator accounts.
                </span>
              </label>
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="super-confirm-phrase">
                  Type GRANT SUPER ADMIN to confirm
                </label>
                <input
                  id="super-confirm-phrase"
                  type="text"
                  className={styles.input}
                  placeholder="GRANT SUPER ADMIN"
                  value={confirmationPhrase}
                  onChange={(e) => setConfirmationPhrase(e.target.value)}
                  disabled={isInviting}
                />
              </div>
            </div>
          ) : null}

          <div>
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={
                isInviting ||
                (role !== 'super_admin' && institutions.length === 0)
              }
            >
              {isInviting ? 'Creating Admin Account...' : 'Create & Assign Admin'}
            </button>
          </div>
        </form>
      </section>

      <section
        className={styles.panelCard}
        aria-labelledby="admins-list-heading"
      >
        <div className={styles.panelCardHeader}>
          <div>
            <h2 id="admins-list-heading" className={styles.panelCardTitle}>
              Administrator Directory ({admins.length})
            </h2>
            <p className={styles.panelCardSubtitle}>
              Soft revocation preserves audit history while immediately
              terminating active sessions.
            </p>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.adminTable}>
            <thead>
              <tr>
                <th>Admin</th>
                <th>Role</th>
                <th>Institution Scope</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((admin) => {
                const isSelf = admin.user_id === currentUserId;
                const isLastActiveSuper =
                  admin.is_active &&
                  admin.role === 'super_admin' &&
                  stats.activeSupers <= 1;
                const isEditing = editingId === admin.id;
                const isBusy = busyRowId === admin.id;

                const roleBadgeClass =
                  admin.role === 'super_admin'
                    ? styles.roleBadgeSuper
                    : admin.role === 'institution_admin'
                      ? styles.roleBadgeInst
                      : styles.roleBadgeEditor;

                return (
                  <tr key={admin.id}>
                    <td>
                      <div className={styles.emailCell}>
                        <span className={styles.emailPrimary}>
                          <span>{admin.email}</span>
                          {isSelf ? (
                            <span className={styles.youTag}>You</span>
                          ) : null}
                        </span>
                        {admin.must_change_password && admin.is_active ? (
                          <span className={styles.pendingTag}>
                            Pending first password change
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td>
                      <span className={`${styles.statusBadge} ${roleBadgeClass}`}>
                        {ROLE_LABELS[admin.role] || admin.role}
                      </span>
                    </td>

                    <td>
                      {admin.role === 'super_admin' ? (
                        <span className={styles.metaSubtext}>
                          All Institutions
                        </span>
                      ) : admin.institution ? (
                        <span>
                          {admin.institution.name}{' '}
                          <span className={styles.metaSubtext}>
                            ({admin.institution.code})
                          </span>
                        </span>
                      ) : (
                        <span className={styles.metaSubtext}>
                          {admin.institution_id || 'Unassigned'}
                        </span>
                      )}
                    </td>

                    <td>
                      {admin.is_active ? (
                        <span
                          className={`${styles.statusBadge} ${styles.statusActive}`}
                        >
                          Active
                        </span>
                      ) : (
                        <div className={styles.emailCell}>
                          <span
                            className={`${styles.statusBadge} ${styles.statusRevoked}`}
                          >
                            Revoked
                          </span>
                          <span className={styles.metaSubtext}>
                            {formatDate(admin.revoked_at)}
                            {admin.revoked_by_email
                              ? ` · ${admin.revoked_by_email}`
                              : ''}
                          </span>
                        </div>
                      )}
                    </td>

                    <td>
                      <div className={styles.emailCell}>
                        <span>{formatDate(admin.created_at)}</span>
                        <span className={styles.metaSubtext}>
                          {admin.created_by_email
                            ? `by ${admin.created_by_email}`
                            : 'Bootstrap / CLI'}
                        </span>
                      </div>
                    </td>

                    <td>
                      {isEditing ? (
                        <div className={styles.editInlinePanel}>
                          <select
                            className={styles.compactSelect}
                            aria-label={`Role for ${admin.email}`}
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value)}
                            disabled={isBusy}
                          >
                            <option value="institution_admin">
                              Institution Admin
                            </option>
                            <option value="paper_editor">Paper Editor</option>
                            <option value="super_admin">Super Admin</option>
                          </select>

                          {editRole !== 'super_admin' ? (
                            <select
                              className={styles.compactSelect}
                              aria-label={`Institution for ${admin.email}`}
                              value={editInstitutionId}
                              onChange={(e) =>
                                setEditInstitutionId(e.target.value)
                              }
                              disabled={isBusy}
                            >
                              {institutions.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name} ({inst.code})
                                </option>
                              ))}
                            </select>
                          ) : null}

                          {editRole === 'super_admin' &&
                          admin.role !== 'super_admin' ? (
                            <>
                              <label className={styles.checkboxRow}>
                                <input
                                  type="checkbox"
                                  checked={editConfirmSuper}
                                  onChange={(e) =>
                                    setEditConfirmSuper(e.target.checked)
                                  }
                                />
                                <span>Confirm Super Admin promotion</span>
                              </label>
                              <input
                                type="text"
                                className={styles.compactInput}
                                placeholder="Type GRANT SUPER ADMIN"
                                value={editPhrase}
                                onChange={(e) => setEditPhrase(e.target.value)}
                              />
                            </>
                          ) : null}

                          <div className={styles.actionRow}>
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
                              onClick={() => submitEdit(admin)}
                              disabled={isBusy}
                            >
                              {isBusy ? 'Saving...' : 'Save'}
                            </button>
                            <button
                              type="button"
                              className={styles.smallBtn}
                              onClick={() => setEditingId(null)}
                              disabled={isBusy}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className={styles.actionRow}>
                          <button
                            type="button"
                            className={styles.smallBtn}
                            onClick={() => startEdit(admin)}
                            disabled={isBusy || isSelf || isLastActiveSuper}
                            title={
                              isSelf
                                ? 'Cannot change your own role here'
                                : isLastActiveSuper
                                  ? 'Cannot demote the last active super_admin'
                                  : 'Change role or institution scope'
                            }
                          >
                            Edit Role
                          </button>

                          {admin.is_active ? (
                            <>
                              {confirmResetId === admin.id ? (
                                <>
                                  <button
                                    type="button"
                                    className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
                                    onClick={() =>
                                      submitStatusAction(admin, 'reset_password')
                                    }
                                    disabled={isBusy}
                                  >
                                    {isBusy ? 'Resetting...' : 'Confirm Reset'}
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.smallBtn}
                                    onClick={() => setConfirmResetId(null)}
                                    disabled={isBusy}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className={styles.smallBtn}
                                  onClick={() => {
                                    setConfirmRevokeId(null);
                                    setConfirmResetId(admin.id);
                                  }}
                                  disabled={isBusy || isSelf}
                                  title={
                                    isSelf
                                      ? 'Use Change Password to rotate your own password'
                                      : 'Generate one-time temporary password and end active sessions'
                                  }
                                >
                                  Reset Password
                                </button>
                              )}

                              {confirmRevokeId === admin.id ? (
                                <>
                                  <button
                                    type="button"
                                    className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                    onClick={() =>
                                      submitStatusAction(admin, 'revoke')
                                    }
                                    disabled={isBusy}
                                  >
                                    {isBusy ? 'Revoking...' : 'Confirm Revoke'}
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.smallBtn}
                                    onClick={() => setConfirmRevokeId(null)}
                                    disabled={isBusy}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                  onClick={() => {
                                    setConfirmResetId(null);
                                    setConfirmRevokeId(admin.id);
                                  }}
                                  disabled={isBusy || isSelf || isLastActiveSuper}
                                  title={
                                    isSelf
                                      ? 'You cannot revoke your own access'
                                      : isLastActiveSuper
                                        ? 'Cannot revoke the last active super_admin'
                                        : 'Revoke access and end active sessions'
                                  }
                                >
                                  Revoke
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
                              onClick={() =>
                                submitStatusAction(admin, 'reactivate')
                              }
                              disabled={isBusy}
                            >
                              {isBusy ? 'Restoring...' : 'Reactivate'}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
