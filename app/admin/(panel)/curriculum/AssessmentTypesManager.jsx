'use client';

import React, { useMemo, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import { buildDiffRows } from './curriculumHelpers.js';
import { DiffReviewList, WizardStepper } from './CurriculumUiPrimitives.jsx';
import SafeDeleteModal from './SafeDeleteModal.jsx';

export default function AssessmentTypesManager({
  role,
  scopedInstitutionId = null,
  canWriteInstitutionOwned = false,
  institutions = [],
  assessmentTypes = [],
  examinationCategories = [],
  dependencies = {},
  onRefresh,
}) {
  const internalCategory = useMemo(
    () =>
      examinationCategories.find((c) => c.category_code === 'internal_exams') ||
      examinationCategories[0] ||
      null,
    [examinationCategories]
  );

  const [institutionFilterId, setInstitutionFilterId] = useState(
    scopedInstitutionId || institutions[0]?.id || ''
  );

  // Wizard: null | { mode: 'create' } | { mode: 'edit', assessmentType }
  const [wizard, setWizard] = useState(null);
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState({
    institution_id: scopedInstitutionId || institutions[0]?.id || '',
    examination_category_id: internalCategory?.id || '',
    code: '',
    name: '',
    display_order: '1',
    is_active: true,
  });
  const [confirmRisk, setConfirmRisk] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const visibleTypes = useMemo(() => {
    if (role !== 'super_admin' || !institutionFilterId) return assessmentTypes;
    return assessmentTypes.filter((a) => a.institution_id === institutionFilterId);
  }, [assessmentTypes, role, institutionFilterId]);

  function clearAlerts() {
    setErrorMsg('');
    setSuccessMsg('');
  }

  function openCreate() {
    clearAlerts();
    setConfirmRisk(false);
    setStep(1);
    setDraft({
      institution_id: scopedInstitutionId || institutionFilterId || institutions[0]?.id || '',
      examination_category_id: internalCategory?.id || '',
      code: '',
      name: '',
      display_order: '1',
      is_active: true,
    });
    setWizard({ mode: 'create' });
  }

  function openEdit(at) {
    clearAlerts();
    setConfirmRisk(false);
    setStep(1);
    setDraft({
      institution_id: at.institution_id,
      examination_category_id: at.examination_category_id,
      code: at.code,
      name: at.name,
      display_order: String(at.display_order || 1),
      is_active: Boolean(at.is_active),
    });
    setWizard({ mode: 'edit', assessmentType: at });
  }

  const diffRows = useMemo(() => {
    if (wizard?.mode !== 'edit') return [];
    return buildDiffRows(wizard.assessmentType, draft, [
      { key: 'name', label: 'Display Name' },
      { key: 'display_order', label: 'Display Order', type: 'number' },
      { key: 'is_active', label: 'Status', type: 'boolean' },
    ]);
  }, [wizard, draft]);

  const hasComparisonImpact = useMemo(() => {
    if (wizard?.mode !== 'edit') return false;
    const at = wizard.assessmentType;
    const pub = dependencies.publishedByAssessmentType?.[at.id] || 0;
    const grps = dependencies.groupsByAssessmentType?.[at.id] || 0;
    const renaming = draft.name.trim() !== at.name;
    const deactivating = at.is_active && !draft.is_active;
    return (pub > 0 || grps > 0) && (renaming || deactivating);
  }, [wizard, draft, dependencies]);

  async function submitAssessmentType() {
    clearAlerts();
    const isEdit = wizard?.mode === 'edit';
    if (!draft.code.trim() || !draft.name.trim()) {
      setErrorMsg('Assessment type code and name are required.');
      return;
    }
    const orderNum = Number(draft.display_order);
    if (!Number.isInteger(orderNum) || orderNum < 1) {
      setErrorMsg('Display order must be a positive integer.');
      return;
    }

    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: wizard.assessmentType.id,
            name: draft.name.trim(),
            display_order: orderNum,
            is_active: Boolean(draft.is_active),
            confirm_risky_change: Boolean(confirmRisk),
          }
        : {
            institution_id: draft.institution_id,
            examination_category_id: draft.examination_category_id,
            code: draft.code.trim(),
            name: draft.name.trim(),
            display_order: orderNum,
            is_active: Boolean(draft.is_active),
          };

      const res = await fetch('/api/admin/assessment-types', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save assessment type.');
        return;
      }
      setWizard(null);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Created'} assessment type "${json.data.name}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving assessment type.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <div className={styles.infoBanner} role="status">
        <div className={styles.infoBannerTitle}>
          D1 / D1a Per-Institution Isolation &amp; Comparison Groups
        </div>
        <p className={styles.infoBannerText}>
          Assessment types (such as CIA I, CIA II, Midterm) are owned per institution and isolate
          both internal-exam visibility (D1/D1a) and Phase 7 AI comparison groups by assessment type.
        </p>
      </div>

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          {errorMsg}
        </div>
      ) : null}
      {successMsg ? (
        <div className={styles.alertSuccess} role="status">
          {successMsg}
        </div>
      ) : null}

      {canWriteInstitutionOwned && wizard ? (
        <section className={styles.wizardCard} aria-label="Assessment type wizard">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                {wizard.mode === 'create'
                  ? 'Guided Create Assessment Type'
                  : `Edit Assessment Type: ${wizard.assessmentType.name}`}
              </h2>
              <p className={styles.panelCardSubtitle}>
                Code and examination category are immutable after creation.
              </p>
            </div>
            <button type="button" className={styles.smallBtn} onClick={() => setWizard(null)}>
              Cancel
            </button>
          </div>
          <WizardStepper
            steps={['1. Assessment Details', wizard.mode === 'create' ? '2. Review & Create' : '2. Diff & Impact Review']}
            activeStep={step}
          />
          {step === 1 ? (
            <div className={styles.form}>
              <div className={styles.formGrid}>
                {role === 'super_admin' && wizard.mode === 'create' ? (
                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="at-inst">Owning Institution *</label>
                    <select
                      id="at-inst"
                      className={styles.selectInput}
                      value={draft.institution_id}
                      onChange={(e) => setDraft((d) => ({ ...d, institution_id: e.target.value }))}
                    >
                      {institutions.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.code})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="at-cat">Examination Category *</label>
                  <select
                    id="at-cat"
                    className={styles.selectInput}
                    value={draft.examination_category_id}
                    disabled={wizard.mode === 'edit'}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, examination_category_id: e.target.value }))
                    }
                  >
                    {examinationCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.display_name} ({c.category_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="at-code">Assessment Code *</label>
                  <input
                    id="at-code"
                    className={styles.input}
                    value={draft.code}
                    disabled={wizard.mode === 'edit'}
                    placeholder="e.g. cia-1"
                    onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="at-name">Display Name *</label>
                  <input
                    id="at-name"
                    className={styles.input}
                    value={draft.name}
                    placeholder="e.g. CIA I / Internal Assessment 1"
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="at-order">Display Order *</label>
                  <input
                    id="at-order"
                    type="number"
                    min={1}
                    className={styles.input}
                    value={draft.display_order}
                    onChange={(e) => setDraft((d) => ({ ...d, display_order: e.target.value }))}
                  />
                </div>
              </div>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={draft.is_active}
                  onChange={(e) => setDraft((d) => ({ ...d, is_active: e.target.checked }))}
                />
                <span>Assessment type active</span>
              </label>
              <div className={styles.wizardFooter}>
                <span className={styles.metaSubtext}>Step 1 of 2</span>
                <button type="button" className={styles.primaryBtn} onClick={() => setStep(2)}>
                  Continue →
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.form}>
              {wizard.mode === 'edit' ? (
                <>
                  <DiffReviewList rows={diffRows} />
                  {hasComparisonImpact ? (
                    <div className={styles.warningBanner}>
                      <div className={styles.warningBannerTitle}>
                        Published Internal Papers &amp; AI Comparison Group Impact
                      </div>
                      <p className={styles.warningBannerText}>
                        {dependencies.publishedByAssessmentType?.[wizard.assessmentType.id] || 0}{' '}
                        published internal paper(s) and{' '}
                        {dependencies.groupsByAssessmentType?.[wizard.assessmentType.id] || 0}{' '}
                        AI comparison group(s) reference this assessment type.
                      </p>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={confirmRisk}
                          onChange={(e) => setConfirmRisk(e.target.checked)}
                        />
                        <span>Confirm renaming or deactivating this active assessment type.</span>
                      </label>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className={styles.infoBanner}>
                  <div className={styles.infoBannerTitle}>Ready to Create Assessment Type</div>
                  <p className={styles.infoBannerText}>
                    {draft.code} — {draft.name} (order #{draft.display_order})
                  </p>
                </div>
              )}
              <div className={styles.wizardFooter}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setStep(1)} disabled={busy}>
                  ← Back
                </button>
                <button type="button" className={styles.primaryBtn} onClick={submitAssessmentType} disabled={busy}>
                  {busy ? 'Saving...' : wizard.mode === 'create' ? 'Create Assessment Type' : 'Confirm & Save'}
                </button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <section className={styles.panelCard} aria-label="Assessment types directory">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Institution Assessment Types</h2>
            <p className={styles.panelCardSubtitle}>
              Internal exam classification slots ({visibleTypes.length} visible).
            </p>
          </div>
          {canWriteInstitutionOwned ? (
            <button
              type="button"
              className={styles.smallBtnPrimary}
              onClick={openCreate}
              disabled={institutions.length === 0 || examinationCategories.length === 0}
            >
              + Add Assessment Type
            </button>
          ) : null}
        </div>

        <div className={styles.filterToolbar}>
          {role === 'super_admin' ? (
            <div className={styles.filterGroup}>
              <label className={styles.label} htmlFor="at-filter-inst">Institution Filter</label>
              <select
                id="at-filter-inst"
                className={styles.compactSelect}
                value={institutionFilterId}
                onChange={(e) => setInstitutionFilterId(e.target.value)}
              >
                <option value="">All Institutions</option>
                {institutions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.code})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            <span>Show inactive</span>
          </label>
        </div>

        {deleteTarget ? (
          <SafeDeleteModal
            target={deleteTarget}
            onClose={() => setDeleteTarget(null)}
            onDeleted={async () => {
              setDeleteTarget(null);
              setSuccessMsg('Assessment type permanently deleted.');
              await onRefresh?.();
            }}
          />
        ) : null}

        {visibleTypes.filter((at) => showInactive || at.is_active).length === 0 ? (
          <div className={styles.emptyState}>
            No assessment types configured for this institution scope yet.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Assessment Type</th>
                  <th>Institution &amp; Category</th>
                  <th>Order</th>
                  <th>Dependencies</th>
                  <th>Status</th>
                  {canWriteInstitutionOwned ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {visibleTypes
                  .filter((at) => showInactive || at.is_active)
                  .map((at) => (
                  <tr key={at.id}>
                    <td>
                      <strong>{at.name}</strong>
                      <div className={styles.metaSubtext}><code>{at.code}</code></div>
                    </td>
                    <td>
                      <strong>{at.institution?.name || '—'}</strong>
                      <div className={styles.metaSubtext}>
                        {at.category?.display_name || at.category?.category_code || '—'}
                      </div>
                    </td>
                    <td>#{at.display_order}</td>
                    <td>
                      <div className={styles.depList}>
                        <span className={styles.depChip}>
                          Published: {dependencies.publishedByAssessmentType?.[at.id] || 0}
                        </span>
                        <span className={styles.depChip}>
                          Comparison Groups: {dependencies.groupsByAssessmentType?.[at.id] || 0}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`${styles.statusBadge} ${at.is_active ? styles.statusActive : styles.statusRevoked}`}>
                        {at.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canWriteInstitutionOwned ? (
                      <td>
                        <div className={styles.actionRow}>
                          <button type="button" className={styles.smallBtn} onClick={() => openEdit(at)}>
                            Edit
                          </button>
                          {!at.is_active ? (
                            <button
                              type="button"
                              className={styles.smallBtn}
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                const res = await fetch('/api/admin/assessment-types', {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ id: at.id, is_active: true }),
                                });
                                setBusy(false);
                                if (res.ok) {
                                  setSuccessMsg(`Reactivated ${at.name}.`);
                                  await onRefresh?.();
                                }
                              }}
                            >
                              Reactivate
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                            onClick={() =>
                              setDeleteTarget({
                                endpoint: '/api/admin/assessment-types',
                                id: at.id,
                                entityLabel: 'Assessment Type',
                                expectedName: at.name,
                              })
                            }
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
