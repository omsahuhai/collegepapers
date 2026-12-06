'use client';

import React, { useState } from 'react';
import styles from '@/styles/admin/admin.module.css';

/**
 * Shared typed-name confirmation modal/banner for permanent hard deletes across
 * catalogue entities (institutions, programs, schemes, semesters, subjects,
 * offerings, adoptions, local subjects, assessment types) AND papers.
 */
export default function SafeDeleteModal({
  target, // { endpoint, method = 'DELETE', payloadKey = 'id', id, entityLabel, expectedName, extraPayload = {} }
  onClose,
  onDeleted,
}) {
  const [typedName, setTypedName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [blockers, setBlockers] = useState([]);

  if (!target) return null;

  const expected = String(target.expectedName || '').trim();
  const matches = Boolean(expected && typedName.trim() === expected);

  async function handleConfirm(e) {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    setErrorMsg('');
    setBlockers([]);
    try {
      const payload = {
        [target.payloadKey || 'id']: target.id,
        confirm_name: typedName.trim(),
        ...(target.extraPayload || {}),
      };
      const res = await fetch(target.endpoint, {
        method: target.method || 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json?.error || `Delete failed (${res.status}).`);
        if (Array.isArray(json?.blockers)) setBlockers(json.blockers);
        return;
      }
      onDeleted?.(json);
    } catch {
      setErrorMsg('Network error while deleting record.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.wizardCard} role="dialog" aria-label={`Confirm permanent delete ${target.entityLabel}`}>
      <div className={styles.panelCardHeader}>
        <div>
          <h3 className={styles.panelCardTitle}>
            Permanently Delete {target.entityLabel}
          </h3>
          <p className={styles.panelCardSubtitle}>
            This removes the database row permanently and logs a full snapshot in audit_logs.
          </p>
        </div>
        <button type="button" className={styles.smallBtn} onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </div>

      {errorMsg ? (
        <div className={styles.alertError} role="alert" style={{ marginBottom: '0.75rem' }}>
          <div>
            <strong>{errorMsg}</strong>
            {blockers.length > 0 ? (
              <div style={{ marginTop: '0.35rem', fontSize: '0.84rem' }}>
                Blocking dependencies: {blockers.join(', ')}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <form onSubmit={handleConfirm} style={{ display: 'grid', gap: '0.75rem' }}>
        <label className={styles.label}>
          Type exact name <code>{expected}</code> to confirm deletion:
        </label>
        <input
          className={styles.input}
          value={typedName}
          onChange={(e) => setTypedName(e.target.value)}
          placeholder={expected}
          autoComplete="off"
          required
        />
        <div className={styles.actionRow}>
          <button
            type="submit"
            className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
            disabled={!matches || busy}
          >
            {busy ? 'Deleting...' : 'Confirm Permanent Delete'}
          </button>
          <button type="button" className={styles.smallBtn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
