'use client';

import React, { useMemo, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import LogoCropUploader from './LogoCropUploader.jsx';
import {
  buildInstitutionDiffRows,
  createEmptyInstitutionDraft,
  INSTITUTION_TYPE_META,
  ISO_DATE_PATTERN,
  normalizeNullable,
  RELATIONSHIP_TYPE_META,
  todayIsoDate,
  validateInstitutionStep1,
  validateInstitutionStep2,
} from './institutionHelpers.js';

function Stepper({ steps, activeStep }) {
  return (
    <div className={styles.wizardStepper} role="list">
      {steps.map((title, idx) => {
        const stepNumber = idx + 1;
        const isActive = stepNumber === activeStep;
        const isDone = stepNumber < activeStep;
        const itemClass = isActive
          ? `${styles.wizardStepItem} ${styles.wizardStepActive}`
          : isDone
            ? `${styles.wizardStepItem} ${styles.wizardStepDone}`
            : styles.wizardStepItem;

        return (
          <div key={title} className={itemClass} role="listitem">
            <span className={styles.wizardStepNumber}>{isDone ? '✓' : stepNumber}</span>
            <span>{title}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CreateInstitutionWizard({ onClose, onCreated }) {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState(() => createEmptyInstitutionDraft());
  const [pendingLogoFile, setPendingLogoFile] = useState(null);
  const [createdInstitution, setCreatedInstitution] = useState(null);
  const [stepError, setStepError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedTypeMeta = INSTITUTION_TYPE_META[draft.institution_type];

  function handleNextFromStep1() {
    const err = validateInstitutionStep1(draft, { isCreate: true });
    if (err) {
      setStepError(err);
      return;
    }
    setStepError('');
    setStep(2);
  }

  function handleNextFromStep2() {
    const err = validateInstitutionStep2(draft);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError('');
    setStep(3);
  }

  async function uploadStagedLogo(institutionId, file) {
    const formData = new FormData();
    formData.append('institution_id', institutionId);
    formData.append('file', file);
    const logoRes = await fetch('/api/admin/institutions/logo', {
      method: 'POST',
      body: formData,
    });
    const logoJson = await logoRes.json().catch(() => ({}));
    return { ok: logoRes.ok, json: logoJson };
  }

  async function handleSubmit() {
    setStepError('');
    setSubmitting(true);
    try {
      let targetInst = createdInstitution;
      if (!targetInst) {
        const payload = {
          code: draft.code.trim().toLowerCase(),
          name: draft.name.trim(),
          short_name: normalizeNullable(draft.short_name),
          institution_type: draft.institution_type,
          district: normalizeNullable(draft.district),
          state: draft.state.trim(),
          country_code: draft.country_code.trim().toUpperCase(),
          website_url: normalizeNullable(draft.website_url),
          address: normalizeNullable(draft.address),
          logo_url: null,
          is_active: Boolean(draft.is_active),
        };

        const res = await fetch('/api/admin/institutions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStepError(json.error || 'Failed to create institution.');
          return;
        }
        targetInst = json.data;
        setCreatedInstitution(targetInst);
      }

      if (pendingLogoFile) {
        const { ok, json: logoJson } = await uploadStagedLogo(targetInst.id, pendingLogoFile);
        if (!ok) {
          setStepError(
            `Institution "${targetInst.name}" was created, but logo upload failed: ${
              logoJson.error || 'Upload error'
            }. Retry the logo upload or finish without a logo.`
          );
          return;
        }
        await onCreated(logoJson.data || targetInst);
        return;
      }

      await onCreated(targetInst);
    } catch {
      setStepError(
        createdInstitution
          ? `Institution "${createdInstitution.name}" was created, but a network error occurred while uploading the logo. Retry or finish without a logo.`
          : 'Network error while creating institution.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={styles.wizardCard} aria-label="Create institution wizard">
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>Guided Create Institution</h2>
          <p className={styles.panelCardSubtitle}>
            Step-by-step registration with code immutability check and catalogue preview.
          </p>
        </div>
        <button type="button" className={styles.smallBtn} onClick={onClose}>
          Cancel
        </button>
      </div>

      <Stepper
        steps={['1. Identity & Type', '2. Location & Contact', '3. Review & Create']}
        activeStep={step}
      />

      {stepError ? <div className={styles.alertError}>{stepError}</div> : null}

      {step === 1 ? (
        <div className={styles.form}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-code">
                Permanent Code Slug *
              </label>
              <input
                id="create-inst-code"
                type="text"
                className={styles.input}
                placeholder="e.g. csvtu-bhilai"
                value={draft.code}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, code: e.target.value.toLowerCase() }))
                }
              />
              <span className={styles.metaSubtext}>
                Lowercase letters, digits, hyphens, or underscores. Cannot be edited after creation.
              </span>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-type">
                Institution Type *
              </label>
              <select
                id="create-inst-type"
                className={styles.selectInput}
                value={draft.institution_type}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, institution_type: e.target.value }))
                }
              >
                {Object.entries(INSTITUTION_TYPE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label} ({key})
                  </option>
                ))}
              </select>
              <span className={styles.metaSubtext}>{selectedTypeMeta?.description}</span>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-name">
                Official Full Name *
              </label>
              <input
                id="create-inst-name"
                type="text"
                className={styles.input}
                placeholder="e.g. Chhattisgarh Swami Vivekanand Technical University"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-short">
                Short Name (optional)
              </label>
              <input
                id="create-inst-short"
                type="text"
                className={styles.input}
                placeholder="e.g. CSVTU"
                value={draft.short_name}
                onChange={(e) => setDraft((prev) => ({ ...prev, short_name: e.target.value }))}
              />
            </div>
          </div>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(e) => setDraft((prev) => ({ ...prev, is_active: e.target.checked }))}
            />
            <span>Mark institution active immediately (visible when published content exists)</span>
          </label>

          <div className={styles.wizardFooter}>
            <span className={styles.metaSubtext}>Step 1 of 3</span>
            <button type="button" className={styles.primaryBtn} onClick={handleNextFromStep1}>
              Continue to Location →
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className={styles.form}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-district">
                District
              </label>
              <input
                id="create-inst-district"
                type="text"
                className={styles.input}
                placeholder="e.g. Durg"
                value={draft.district}
                onChange={(e) => setDraft((prev) => ({ ...prev, district: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-state">
                State *
              </label>
              <input
                id="create-inst-state"
                type="text"
                className={styles.input}
                value={draft.state}
                onChange={(e) => setDraft((prev) => ({ ...prev, state: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-country">
                Country Code (ISO-2) *
              </label>
              <input
                id="create-inst-country"
                type="text"
                maxLength={2}
                className={styles.input}
                value={draft.country_code}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, country_code: e.target.value.toUpperCase() }))
                }
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-website">
                Website URL
              </label>
              <input
                id="create-inst-website"
                type="url"
                className={styles.input}
                placeholder="https://example.edu.in"
                value={draft.website_url}
                onChange={(e) => setDraft((prev) => ({ ...prev, website_url: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="create-inst-address">
                Campus Address
              </label>
              <input
                id="create-inst-address"
                type="text"
                className={styles.input}
                placeholder="Street, City, PIN"
                value={draft.address}
                onChange={(e) => setDraft((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup} style={{ gridColumn: '1 / -1' }}>
              <LogoCropUploader
                currentLogoUrl={null}
                institutionName={draft.name || draft.code || 'Institution'}
                stagedFile={pendingLogoFile}
                removeMarked={false}
                onSelectFile={setPendingLogoFile}
                disabled={submitting}
                idPrefix="create-inst-logo"
              />
            </div>
          </div>

          <div className={styles.wizardFooter}>
            <button type="button" className={styles.secondaryBtn} onClick={() => setStep(1)}>
              ← Back to Identity
            </button>
            <button type="button" className={styles.primaryBtn} onClick={handleNextFromStep2}>
              Review & Confirm →
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className={styles.form}>
          <div className={styles.infoBanner}>
            <div className={styles.infoBannerTitle}>Catalogue Discovery Preview</div>
            <p className={styles.infoBannerText}>
              {draft.institution_type === 'affiliated_college'
                ? 'This affiliated college will appear under its parent university once you link an active affiliation relationship below.'
                : `This ${selectedTypeMeta?.label.toLowerCase()} is eligible for top-level directory discovery when active.`}
            </p>
          </div>

          <div className={styles.profileGrid}>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Permanent Code</span>
              <span className={styles.profileValue}>{draft.code.trim().toLowerCase()}</span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Institution Type</span>
              <span className={styles.profileValue}>
                {selectedTypeMeta?.label} ({draft.institution_type})
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Official Name</span>
              <span className={styles.profileValue}>{draft.name.trim()}</span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Short Name</span>
              <span className={styles.profileValue}>{normalizeNullable(draft.short_name) || '—'}</span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Location</span>
              <span className={styles.profileValue}>
                {[normalizeNullable(draft.district), draft.state.trim(), draft.country_code.trim().toUpperCase()]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Active Status</span>
              <span className={styles.profileValue}>{draft.is_active ? 'Active' : 'Inactive'}</span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Staged Logo</span>
              <span className={styles.profileValue}>
                {pendingLogoFile
                  ? `${pendingLogoFile.name} (${pendingLogoFile.size.toLocaleString()} bytes)`
                  : 'None'}
              </span>
            </div>
          </div>

          <div className={styles.wizardFooter}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setStep(2)}
              disabled={submitting || Boolean(createdInstitution)}
            >
              ← Back to Location
            </button>
            <div className={styles.actionRow}>
              {createdInstitution ? (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => onCreated(createdInstitution)}
                  disabled={submitting}
                >
                  Finish Without Logo
                </button>
              ) : null}
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting
                  ? createdInstitution
                    ? 'Retrying Logo Upload...'
                    : 'Creating Institution...'
                  : createdInstitution
                    ? 'Retry Logo Upload'
                    : 'Create Institution'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function EditInstitutionWizard({
  institution,
  dependencies,
  initialDraft,
  onClose,
  onUpdated,
}) {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState(initialDraft);
  const [pendingLogoFile, setPendingLogoFile] = useState(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [confirmRiskyChange, setConfirmRiskyChange] = useState(false);
  const [stepError, setStepError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const diffRows = useMemo(
    () =>
      buildInstitutionDiffRows(institution, draft, {
        pendingLogoFile,
        removeLogo,
      }),
    [institution, draft, pendingLogoFile, removeLogo]
  );
  const changedRows = useMemo(() => diffRows.filter((row) => row.changed), [diffRows]);

  const typeChangeBlockReason = useMemo(() => {
    if (draft.institution_type === institution.institution_type) return '';
    if ((dependencies?.publishedPapers || 0) > 0) {
      return `Blocked on server: ${dependencies.publishedPapers} published paper(s) exist for this institution.`;
    }
    if (institution.institution_type === 'university') {
      const reasons = [];
      if (dependencies?.authoritySchemes > 0) reasons.push(`${dependencies.authoritySchemes} scheme(s)`);
      if (dependencies?.parentRelationships > 0) reasons.push(`${dependencies.parentRelationships} parent link(s)`);
      if (dependencies?.awardingOrExamOfferings > 0) {
        reasons.push(`${dependencies.awardingOrExamOfferings} authority offering(s)`);
      }
      if (reasons.length > 0) {
        return `Blocked on server: referenced by ${reasons.join(', ')}.`;
      }
    }
    if (
      institution.institution_type === 'affiliated_college' &&
      (dependencies?.activeChildAffiliations || 0) > 0
    ) {
      return `Blocked on server: end ${dependencies.activeChildAffiliations} active affiliated_to link(s) first.`;
    }
    return '';
  }, [dependencies, draft.institution_type, institution.institution_type]);

  const requiresDeactivationConfirm =
    institution.is_active === true &&
    draft.is_active === false &&
    (dependencies?.publishedPapers || 0) > 0;

  function handleNextToReview() {
    const err1 = validateInstitutionStep1(draft, { isCreate: false });
    if (err1) {
      setStepError(err1);
      return;
    }
    const err2 = validateInstitutionStep2(draft);
    if (err2) {
      setStepError(err2);
      return;
    }
    if (typeChangeBlockReason) {
      setStepError(typeChangeBlockReason);
      return;
    }
    setStepError('');
    setConfirmRiskyChange(false);
    setStep(2);
  }

  async function handleSave() {
    if (changedRows.length === 0) {
      setStepError('No changes detected.');
      return;
    }
    if (requiresDeactivationConfirm && !confirmRiskyChange) {
      setStepError(
        'Check the impact confirmation box before deactivating an institution with published papers.'
      );
      return;
    }

    setStepError('');
    setSubmitting(true);
    try {
      const hasMetadataChanges = changedRows.some((row) => row.key !== 'logo_url');
      let latestInstitution = institution;

      if (hasMetadataChanges) {
        const payload = {
          id: institution.id,
          name: draft.name.trim(),
          short_name: normalizeNullable(draft.short_name),
          institution_type: draft.institution_type,
          district: normalizeNullable(draft.district),
          state: draft.state.trim(),
          country_code: draft.country_code.trim().toUpperCase(),
          website_url: normalizeNullable(draft.website_url),
          address: normalizeNullable(draft.address),
          is_active: Boolean(draft.is_active),
          confirm_risky_change: Boolean(confirmRiskyChange),
        };

        const res = await fetch('/api/admin/institutions', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStepError(json.error || 'Failed to update institution.');
          return;
        }
        latestInstitution = json.data;
      }

      if (pendingLogoFile) {
        const formData = new FormData();
        formData.append('institution_id', institution.id);
        formData.append('file', pendingLogoFile);
        const logoRes = await fetch('/api/admin/institutions/logo', {
          method: 'POST',
          body: formData,
        });
        const logoJson = await logoRes.json().catch(() => ({}));
        if (!logoRes.ok) {
          setStepError(logoJson.error || 'Failed uploading institution logo.');
          return;
        }
        latestInstitution = logoJson.data || latestInstitution;
      } else if (removeLogo && institution.logo_url) {
        const delRes = await fetch(
          `/api/admin/institutions/logo?institution_id=${encodeURIComponent(institution.id)}`,
          { method: 'DELETE' }
        );
        const delJson = await delRes.json().catch(() => ({}));
        if (!delRes.ok) {
          setStepError(delJson.error || 'Failed removing institution logo.');
          return;
        }
        latestInstitution = delJson.data || latestInstitution;
      }

      await onUpdated(latestInstitution);
    } catch {
      setStepError('Network error while updating institution.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={styles.wizardCard} aria-label={`Edit institution ${institution.name}`}>
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>Edit Institution: {institution.name}</h2>
          <p className={styles.panelCardSubtitle}>
            Code <code>{institution.code}</code> is immutable after creation. Review field diffs
            before applying changes.
          </p>
        </div>
        <button type="button" className={styles.smallBtn} onClick={onClose}>
          Cancel
        </button>
      </div>

      <Stepper steps={['1. Edit Fields', '2. Diff & Impact Review']} activeStep={step} />

      <div className={styles.depList} aria-label="Institution dependency summary">
        <span className={styles.depChip}>Published papers: {dependencies?.publishedPapers ?? 0}</span>
        <span className={styles.depChip}>Offerings: {dependencies?.offerings ?? 0}</span>
        <span className={styles.depChip}>Schemes: {dependencies?.authoritySchemes ?? 0}</span>
        <span className={styles.depChip}>
          Active affiliations: {dependencies?.activeChildAffiliations ?? 0}
        </span>
      </div>

      {stepError ? <div className={styles.alertError}>{stepError}</div> : null}

      {step === 1 ? (
        <div className={styles.form}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-code">
                Permanent Code (Locked)
              </label>
              <input
                id="edit-inst-code"
                type="text"
                className={styles.input}
                value={institution.code}
                disabled
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-type">
                Institution Type
              </label>
              <select
                id="edit-inst-type"
                className={styles.selectInput}
                value={draft.institution_type}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, institution_type: e.target.value }))
                }
              >
                {Object.entries(INSTITUTION_TYPE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label} ({key})
                  </option>
                ))}
              </select>
              {typeChangeBlockReason ? (
                <span className={styles.metaSubtext}>{typeChangeBlockReason}</span>
              ) : null}
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-name">
                Official Full Name *
              </label>
              <input
                id="edit-inst-name"
                type="text"
                className={styles.input}
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-short">
                Short Name
              </label>
              <input
                id="edit-inst-short"
                type="text"
                className={styles.input}
                value={draft.short_name}
                onChange={(e) => setDraft((prev) => ({ ...prev, short_name: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-district">
                District
              </label>
              <input
                id="edit-inst-district"
                type="text"
                className={styles.input}
                value={draft.district}
                onChange={(e) => setDraft((prev) => ({ ...prev, district: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-state">
                State *
              </label>
              <input
                id="edit-inst-state"
                type="text"
                className={styles.input}
                value={draft.state}
                onChange={(e) => setDraft((prev) => ({ ...prev, state: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-country">
                Country Code (ISO-2) *
              </label>
              <input
                id="edit-inst-country"
                type="text"
                maxLength={2}
                className={styles.input}
                value={draft.country_code}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, country_code: e.target.value.toUpperCase() }))
                }
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-website">
                Website URL
              </label>
              <input
                id="edit-inst-website"
                type="url"
                className={styles.input}
                value={draft.website_url}
                onChange={(e) => setDraft((prev) => ({ ...prev, website_url: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="edit-inst-address">
                Campus Address
              </label>
              <input
                id="edit-inst-address"
                type="text"
                className={styles.input}
                value={draft.address}
                onChange={(e) => setDraft((prev) => ({ ...prev, address: e.target.value }))}
              />
            </div>

            <div className={styles.fieldGroup} style={{ gridColumn: '1 / -1' }}>
              <LogoCropUploader
                currentLogoUrl={institution.logo_url}
                institutionName={draft.name || institution.name}
                stagedFile={pendingLogoFile}
                removeMarked={removeLogo}
                onSelectFile={(file) => {
                  setPendingLogoFile(file);
                  if (file) setRemoveLogo(false);
                }}
                onMarkRemove={(nextRemove) => {
                  setRemoveLogo(nextRemove);
                  if (nextRemove) setPendingLogoFile(null);
                }}
                disabled={submitting}
                idPrefix="edit-inst-logo"
              />
            </div>
          </div>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(e) => setDraft((prev) => ({ ...prev, is_active: e.target.checked }))}
            />
            <span>Institution is active in catalogue</span>
          </label>

          <div className={styles.wizardFooter}>
            <span className={styles.metaSubtext}>
              {changedRows.length} field(s) modified
            </span>
            <button type="button" className={styles.primaryBtn} onClick={handleNextToReview}>
              Review Diff & Impact →
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className={styles.form}>
          {changedRows.length === 0 ? (
            <div className={styles.infoBanner}>
              <div className={styles.infoBannerTitle}>No pending changes</div>
              <p className={styles.infoBannerText}>
                Go back to modify one or more fields before saving.
              </p>
            </div>
          ) : (
            <div className={styles.diffGrid}>
              {changedRows.map((row) => (
                <div key={row.key} className={`${styles.diffRow} ${styles.diffRowChanged}`}>
                  <span className={styles.diffField}>{row.label}</span>
                  <span className={styles.diffBefore}>{row.beforeDisplay}</span>
                  <span aria-hidden="true">→</span>
                  <span className={styles.diffAfter}>{row.afterDisplay}</span>
                </div>
              ))}
            </div>
          )}

          {requiresDeactivationConfirm ? (
            <div className={styles.warningBanner}>
              <div className={styles.warningBannerTitle}>High-Impact Deactivation Warning</div>
              <p className={styles.warningBannerText}>
                This institution currently has {dependencies.publishedPapers} published paper(s).
                Setting Active Status to Inactive immediately hides those papers from students on
                the public portal.
              </p>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={confirmRiskyChange}
                  onChange={(e) => setConfirmRiskyChange(e.target.checked)}
                />
                <span>
                  I understand deactivating hides {dependencies.publishedPapers} published paper(s)
                  from public discovery.
                </span>
              </label>
            </div>
          ) : null}

          <div className={styles.wizardFooter}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setStep(1)}
              disabled={submitting}
            >
              ← Back to Edit
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={handleSave}
              disabled={submitting || changedRows.length === 0}
            >
              {submitting ? 'Saving Changes...' : 'Confirm & Save Changes'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function RelationshipWizard({
  institutions,
  existingRelationship = null,
  onClose,
  onSaved,
}) {
  const isEditing = Boolean(existingRelationship);
  const [step, setStep] = useState(1);
  const [parentId, setParentId] = useState(
    existingRelationship?.parent_institution_id || institutions[0]?.id || ''
  );
  const [childId, setChildId] = useState(
    existingRelationship?.child_institution_id || institutions[1]?.id || institutions[0]?.id || ''
  );
  const [relType, setRelType] = useState(
    existingRelationship?.relationship_type || 'affiliated_to'
  );
  const [validFrom, setValidFrom] = useState(
    existingRelationship?.valid_from || todayIsoDate()
  );
  const [validUntil, setValidUntil] = useState(existingRelationship?.valid_until || '');
  const [stepError, setStepError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const instMap = useMemo(() => {
    const map = new Map();
    for (const inst of institutions) {
      map.set(inst.id, inst);
    }
    return map;
  }, [institutions]);

  function handleNextStep() {
    if (!parentId || !childId) {
      setStepError('Select both parent and child institutions.');
      return;
    }
    if (parentId === childId) {
      setStepError('Parent and child institutions must be different.');
      return;
    }
    if (!RELATIONSHIP_TYPE_META[relType]) {
      setStepError('Select a valid relationship type.');
      return;
    }
    if (!ISO_DATE_PATTERN.test(validFrom)) {
      setStepError('Valid From must use YYYY-MM-DD format.');
      return;
    }
    if (validUntil && !ISO_DATE_PATTERN.test(validUntil)) {
      setStepError('Valid Until must use YYYY-MM-DD format.');
      return;
    }
    if (validUntil && validUntil <= validFrom) {
      setStepError('Valid Until must be strictly after Valid From.');
      return;
    }
    setStepError('');
    setStep(2);
  }

  async function handleSubmit() {
    setStepError('');
    setSubmitting(true);
    try {
      const payload = {
        ...(isEditing ? { id: existingRelationship.id } : {}),
        parent_institution_id: parentId,
        child_institution_id: childId,
        relationship_type: relType,
        valid_from: validFrom,
        valid_until: validUntil ? validUntil.trim() : null,
      };

      const res = await fetch('/api/admin/relationships', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStepError(json.error || 'Failed to save institutional relationship.');
        return;
      }
      await onSaved(json.data);
    } catch {
      setStepError('Network error while saving institutional relationship.');
    } finally {
      setSubmitting(false);
    }
  }

  const parentInst = instMap.get(parentId);
  const childInst = instMap.get(childId);

  return (
    <section className={styles.wizardCard} aria-label="Institution relationship wizard">
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>
            {isEditing ? 'Edit Institutional Relationship' : 'Guided Add Relationship'}
          </h2>
          <p className={styles.panelCardSubtitle}>
            Non-overlapping time-bounded affiliation or autonomous successor history.
          </p>
        </div>
        <button type="button" className={styles.smallBtn} onClick={onClose}>
          Cancel
        </button>
      </div>

      <Stepper steps={['1. Parties, Type & Dates', '2. Review & Save']} activeStep={step} />

      {stepError ? <div className={styles.alertError}>{stepError}</div> : null}

      {step === 1 ? (
        <div className={styles.form}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="rel-parent-select">
                Parent Institution *
              </label>
              <select
                id="rel-parent-select"
                className={styles.selectInput}
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.code} — {inst.institution_type})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="rel-child-select">
                Child Institution *
              </label>
              <select
                id="rel-child-select"
                className={styles.selectInput}
                value={childId}
                onChange={(e) => setChildId(e.target.value)}
              >
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name} ({inst.code} — {inst.institution_type})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="rel-type-select">
                Relationship Type *
              </label>
              <select
                id="rel-type-select"
                className={styles.selectInput}
                value={relType}
                onChange={(e) => setRelType(e.target.value)}
              >
                {Object.entries(RELATIONSHIP_TYPE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label} ({key})
                  </option>
                ))}
              </select>
              <span className={styles.metaSubtext}>
                {RELATIONSHIP_TYPE_META[relType]?.description}
              </span>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="rel-valid-from">
                Valid From *
              </label>
              <input
                id="rel-valid-from"
                type="date"
                className={styles.input}
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="rel-valid-until">
                Valid Until (blank = ongoing)
              </label>
              <input
                id="rel-valid-until"
                type="date"
                className={styles.input}
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>
          </div>

          <div className={styles.wizardFooter}>
            <span className={styles.metaSubtext}>Database enforces non-overlapping windows</span>
            <button type="button" className={styles.primaryBtn} onClick={handleNextStep}>
              Review Relationship →
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className={styles.form}>
          <div className={styles.profileGrid}>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Parent Institution</span>
              <span className={styles.profileValue}>
                {parentInst ? `${parentInst.name} (${parentInst.code})` : parentId}
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Relationship Type</span>
              <span className={styles.profileValue}>
                {RELATIONSHIP_TYPE_META[relType]?.label} ({relType})
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Child Institution</span>
              <span className={styles.profileValue}>
                {childInst ? `${childInst.name} (${childInst.code})` : childId}
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Effective Window</span>
              <span className={styles.profileValue}>
                {validFrom} → {validUntil || 'Ongoing'}
              </span>
            </div>
          </div>

          <div className={styles.wizardFooter}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setStep(1)}
              disabled={submitting}
            >
              ← Back
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={handleSubmit}
              disabled={submitting}
            >
              {submitting
                ? 'Saving Relationship...'
                : isEditing
                  ? 'Save Relationship Changes'
                  : 'Create Relationship'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
