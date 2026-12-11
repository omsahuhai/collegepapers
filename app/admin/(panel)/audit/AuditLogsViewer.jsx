'use client';

import React, { useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';

const KNOWN_ENTITY_TYPES = [
  'institutions',
  'institution_relationships',
  'academic_programs',
  'academic_schemes',
  'semesters',
  'scheme_subjects',
  'institution_course_offerings',
  'offering_scheme_adoptions',
  'offering_local_subjects',
  'assessment_types',
  'papers',
  'paper_student_categories',
  'paper_institution_visibility',
  'paper_processing_jobs',
  'admin_roles',
  'audit_logs',
  'storage',
];

function formatTimestamp(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'medium',
    });
  } catch {
    return String(ts);
  }
}

export default function AuditLogsViewer({ initialData }) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState({
    from: initialData?.filters?.from || '',
    to: initialData?.filters?.to || '',
    institutionId: initialData?.filters?.institutionId || '',
    actorUserId: initialData?.filters?.actorUserId || '',
    action: initialData?.filters?.action || '',
    entityType: initialData?.filters?.entityType || '',
  });
  const [cursorStack, setCursorStack] = useState([]);
  const [currentCursor, setCurrentCursor] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    role,
    scopeMode,
    canExportCsv,
    hasMore,
    nextCursor,
    items = [],
    actorOptions = [],
    institutionOptions = [],
  } = data;

  function buildSearchParams(targetFilters, targetCursor = '') {
    const params = new URLSearchParams();
    if (targetFilters.from) params.set('from', targetFilters.from);
    if (targetFilters.to) params.set('to', targetFilters.to);
    if (role === 'super_admin' && targetFilters.institutionId) {
      params.set('institution_id', targetFilters.institutionId);
    }
    if (role !== 'paper_editor' && targetFilters.actorUserId) {
      params.set('actor_user_id', targetFilters.actorUserId);
    }
    if (targetFilters.action.trim()) params.set('action', targetFilters.action.trim());
    if (targetFilters.entityType) params.set('entity_type', targetFilters.entityType);
    if (targetCursor) params.set('cursor', targetCursor);
    return params;
  }

  async function fetchAuditPage({
    nextFilters = filters,
    cursor = '',
    nextStack = cursorStack,
  } = {}) {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = buildSearchParams(nextFilters, cursor);
      const res = await fetch(`/api/admin/audit?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error || 'Failed loading audit logs.');
        return;
      }
      setData(json);
      setCurrentCursor(cursor);
      setCursorStack(nextStack);
      setExpandedId(null);
    } catch {
      setErrorMsg('Network error loading audit logs.');
    } finally {
      setLoading(false);
    }
  }

  function handleApplyFilters(event) {
    event.preventDefault();
    fetchAuditPage({ nextFilters: filters, cursor: '', nextStack: [] });
  }

  function handleResetFilters() {
    const cleared = {
      from: '',
      to: '',
      institutionId: '',
      actorUserId: '',
      action: '',
      entityType: '',
    };
    setFilters(cleared);
    fetchAuditPage({ nextFilters: cleared, cursor: '', nextStack: [] });
  }

  function handleNextPage() {
    if (!hasMore || !nextCursor) return;
    fetchAuditPage({
      nextFilters: filters,
      cursor: nextCursor,
      nextStack: [...cursorStack, currentCursor],
    });
  }

  function handlePrevPage() {
    if (cursorStack.length === 0) return;
    const prevCursor = cursorStack[cursorStack.length - 1] || '';
    fetchAuditPage({
      nextFilters: filters,
      cursor: prevCursor,
      nextStack: cursorStack.slice(0, -1),
    });
  }

  const exportParams = buildSearchParams(filters, '');
  const exportHref = `/api/admin/audit/export${
    exportParams.toString() ? `?${exportParams.toString()}` : ''
  }`;

  const entityChoices = Array.from(
    new Set([...KNOWN_ENTITY_TYPES, ...items.map((r) => r.entity_type).filter(Boolean)])
  ).sort();

  const scopeNotice =
    scopeMode === 'global'
      ? 'Super Admin view: inspecting all permanent append-only audit records across the platform.'
      : scopeMode === 'institution'
        ? 'Institution Admin view: strictly scoped to events belonging to your institution.'
        : 'Paper Editor view: strictly scoped to actions performed by your account.';

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <section className={styles.heroCard} aria-labelledby="audit-heading">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              Read-Only · Append-Only Rule #13
            </span>
            <h1 id="audit-heading" className={styles.heroTitle}>
              Audit Log Viewer
            </h1>
          </div>

          <div className={styles.actionRow}>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => fetchAuditPage({ nextFilters: filters, cursor: currentCursor, nextStack: cursorStack })}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            {canExportCsv ? (
              <a
                href={exportHref}
                className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
              >
                Export Filtered CSV (max 5,000)
              </a>
            ) : null}
          </div>
        </div>

        <p className={styles.heroDesc}>
          {scopeNotice} Sensitive keys matching password, token, secret, or credential
          patterns are automatically redacted server-side before diffs or exports are built.
        </p>
      </section>

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <section className={styles.panelCard} aria-label="Audit log filters">
        <form onSubmit={handleApplyFilters} className={styles.formGrid}>
          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="audit-from">
              From Date
            </label>
            <input
              id="audit-from"
              type="date"
              className={styles.compactInput}
              value={filters.from}
              onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="audit-to">
              To Date
            </label>
            <input
              id="audit-to"
              type="date"
              className={styles.compactInput}
              value={filters.to}
              onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            />
          </div>

          {role === 'super_admin' ? (
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="audit-institution">
                Institution
              </label>
              <select
                id="audit-institution"
                className={styles.compactSelect}
                value={filters.institutionId}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, institutionId: e.target.value }))
                }
              >
                <option value="">All Institutions</option>
                {institutionOptions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {`${inst.name} (${inst.code})`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {role !== 'paper_editor' ? (
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="audit-actor">
                Actor
              </label>
              <select
                id="audit-actor"
                className={styles.compactSelect}
                value={filters.actorUserId}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, actorUserId: e.target.value }))
                }
              >
                <option value="">All Visible Actors</option>
                {actorOptions.map((actor) => (
                  <option key={actor.id} value={actor.id}>
                    {actor.email}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="audit-action">
              Action Type
            </label>
            <input
              id="audit-action"
              type="text"
              placeholder="e.g. PAPER_PUBLISHED"
              className={styles.compactInput}
              value={filters.action}
              onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="audit-entity-type">
              Entity Type
            </label>
            <select
              id="audit-entity-type"
              className={styles.compactSelect}
              value={filters.entityType}
              onChange={(e) =>
                setFilters((f) => ({ ...f, entityType: e.target.value }))
              }
            >
              <option value="">All Entities</option>
              {entityChoices.map((et) => (
                <option key={et} value={et}>
                  {et}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.actionRow}>
            <button
              type="submit"
              className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
              disabled={loading}
            >
              Apply Filters
            </button>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleResetFilters}
              disabled={loading}
            >
              Reset
            </button>
          </div>
        </form>
      </section>

      <section className={styles.panelCard} aria-label="Audit log entries">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>
              {`Audit Entries (Page ${cursorStack.length + 1})`}
            </h2>
            <p className={styles.panelCardSubtitle}>
              Keyset-paginated chronologically (created_at, id). Expand any row to inspect
              redacted before/after diffs.
            </p>
          </div>
          <div className={styles.actionRow}>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handlePrevPage}
              disabled={loading || cursorStack.length === 0}
            >
              Previous
            </button>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleNextPage}
              disabled={loading || !hasMore}
            >
              Next
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className={styles.emptyState}>
            No audit log entries match your current scope and filters.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>ID / Time</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                  <th>Institution</th>
                  <th>Diff</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const isExpanded = expandedId === row.id;
                  return (
                    <React.Fragment key={row.id}>
                      <tr>
                        <td>
                          <strong>{`#${row.id}`}</strong>
                          <div className={styles.metaSubtext}>
                            {formatTimestamp(row.created_at)}
                          </div>
                        </td>
                        <td>
                          <code>{row.action}</code>
                        </td>
                        <td>
                          <span>{row.entity_type}</span>
                          {row.entity_id ? (
                            <div className={styles.metaSubtext}>
                              <code>{row.entity_id}</code>
                            </div>
                          ) : null}
                        </td>
                        <td>{row.actor_email}</td>
                        <td>{row.institution_name}</td>
                        <td>
                          <button
                            type="button"
                            className={styles.smallBtn}
                            onClick={() =>
                              setExpandedId(isExpanded ? null : row.id)
                            }
                            aria-expanded={isExpanded}
                          >
                            {isExpanded ? 'Hide Diff' : 'Inspect Diff'}
                          </button>
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr>
                          <td colSpan={6}>
                            <div className={styles.diffGrid}>
                              {row.diff_rows && row.diff_rows.length > 0 ? (
                                row.diff_rows.map((d) => (
                                  <div
                                    key={d.field}
                                    className={`${styles.diffRow} ${
                                      d.changed ? styles.diffRowChanged : ''
                                    }`}
                                  >
                                    <span className={styles.diffField}>{d.field}</span>
                                    <span className={styles.diffBefore}>{d.before}</span>
                                    <span aria-hidden="true">→</span>
                                    <span className={styles.diffAfter}>{d.after}</span>
                                  </div>
                                ))
                              ) : (
                                <div className={styles.metaSubtext}>
                                  No structured before_data or after_data payload on this event.
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
