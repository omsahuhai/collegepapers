'use client';

import React, { useMemo, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import {
  buildDiffRows,
  CODE_PATTERN,
  formatBatchWindow,
  groupSchemeStructure,
  normalizeNullable,
} from './curriculumHelpers.js';
import { DiffReviewList, WizardStepper } from './CurriculumUiPrimitives.jsx';
import SafeDeleteModal from './SafeDeleteModal.jsx';
import { COURSE_CATEGORIES } from '../../../../lib/admin/academic-fields.mjs';

export default function OfferingsAdoptionsManager({
  role,
  scopedInstitutionId = null,
  canWriteInstitutionOwned = false,
  institutions = [],
  programs = [],
  schemes = [],
  semesters = [],
  schemeSubjects = [],
  offerings = [],
  adoptions = [],
  localSubjects = [],
  dependencies = {},
  onRefresh,
}) {
  const [institutionFilterId, setInstitutionFilterId] = useState(
    scopedInstitutionId || institutions[0]?.id || ''
  );
  const [selectedOfferingId, setSelectedOfferingId] = useState(offerings[0]?.id || '');

  // Offering wizard: null | { mode: 'create' } | { mode: 'edit', offering }
  const [offWizard, setOffWizard] = useState(null);
  const [offStep, setOffStep] = useState(1);
  const [offDraft, setOffDraft] = useState({
    institution_id: scopedInstitutionId || institutions[0]?.id || '',
    academic_program_id: programs[0]?.id || '',
    awarding_institution_id: institutions[0]?.id || '',
    examination_authority_id: institutions[0]?.id || '',
    code: '',
    display_name: '',
    is_active: true,
  });
  const [offConfirmRisk, setOffConfirmRisk] = useState(false);

  // Adoption wizard: null | { mode: 'create', offering } | { mode: 'edit', offering, adoption }
  const [adoptWizard, setAdoptWizard] = useState(null);
  const [adoptStep, setAdoptStep] = useState(1);
  const [adoptDraft, setAdoptDraft] = useState({
    academic_scheme_id: '',
    batch_start: new Date().getFullYear(),
    batch_end: '',
    is_current: true,
  });
  const [adoptConfirmRisk, setAdoptConfirmRisk] = useState(false);

  // Local Subject wizard: null | { mode: 'create', offering } | { mode: 'edit', offering, localSubject }
  const [localWizard, setLocalWizard] = useState(null);
  const [localStep, setLocalStep] = useState(1);
  const [localDraft, setLocalDraft] = useState({
    semester_id: '',
    subject_code: '',
    subject_name: '',
    subject_type: 'local_elective',
    credits: '4',
    is_active: true,
  });
  const [localConfirmRisk, setLocalConfirmRisk] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function reactivateEntity(endpoint, id, label) {
    setBusy(true);
    setErrorMsg('');
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, is_active: true }),
    });
    setBusy(false);
    if (res.ok) {
      setSuccessMsg(`Reactivated ${label}.`);
      await onRefresh?.();
    } else {
      const json = await res.json().catch(() => ({}));
      setErrorMsg(json?.error || `Failed to reactivate ${label}.`);
    }
  }

  const visibleOfferings = useMemo(() => {
    if (role !== 'super_admin' || !institutionFilterId) return offerings;
    return offerings.filter((o) => o.institution_id === institutionFilterId);
  }, [offerings, role, institutionFilterId]);

  const activeOffering = useMemo(() => {
    return (
      visibleOfferings.find((o) => o.id === selectedOfferingId) ||
      visibleOfferings[0] ||
      null
    );
  }, [visibleOfferings, selectedOfferingId]);

  const activeOfferingAdoptions = useMemo(() => {
    if (!activeOffering) return [];
    return adoptions
      .filter((a) => a.institution_course_offering_id === activeOffering.id)
      .sort((a, b) => b.batch_start - a.batch_start);
  }, [adoptions, activeOffering]);

  const activeOfferingLocalSubjects = useMemo(() => {
    if (!activeOffering) return [];
    return localSubjects.filter((l) => l.institution_course_offering_id === activeOffering.id);
  }, [localSubjects, activeOffering]);

  // Semesters belonging to any scheme currently adopted by activeOffering
  const adoptedSemesterOptions = useMemo(() => {
    const adoptedSchemeIds = new Set(activeOfferingAdoptions.map((a) => a.academic_scheme_id));
    const schemeNameMap = new Map(schemes.map((s) => [s.id, s.name]));
    return semesters
      .filter((sem) => adoptedSchemeIds.has(sem.academic_scheme_id))
      .map((sem) => ({
        ...sem,
        schemeName: schemeNameMap.get(sem.academic_scheme_id) || '',
      }));
  }, [activeOfferingAdoptions, semesters, schemes]);

  const previewedAdoptionScheme = useMemo(
    () => schemes.find((s) => s.id === adoptDraft.academic_scheme_id) || null,
    [schemes, adoptDraft.academic_scheme_id]
  );

  const previewedAdoptionTree = useMemo(
    () =>
      previewedAdoptionScheme
        ? groupSchemeStructure(previewedAdoptionScheme.id, semesters, schemeSubjects)
        : [],
    [previewedAdoptionScheme, semesters, schemeSubjects]
  );

  function clearAlerts() {
    setErrorMsg('');
    setSuccessMsg('');
  }

  function openCreateOffering() {
    clearAlerts();
    setAdoptWizard(null);
    setLocalWizard(null);
    setOffConfirmRisk(false);
    setOffStep(1);
    const defaultInst =
      scopedInstitutionId || institutionFilterId || institutions[0]?.id || '';
    const defaultAuthority =
      institutions.find((i) => i.institution_type === 'university')?.id || defaultInst;
    setOffDraft({
      institution_id: defaultInst,
      academic_program_id: programs[0]?.id || '',
      awarding_institution_id: defaultAuthority,
      examination_authority_id: defaultAuthority,
      code: '',
      display_name: '',
      is_active: true,
    });
    setOffWizard({ mode: 'create' });
  }

  function openEditOffering(offering) {
    clearAlerts();
    setAdoptWizard(null);
    setLocalWizard(null);
    setOffConfirmRisk(false);
    setOffStep(1);
    setOffDraft({
      institution_id: offering.institution_id,
      academic_program_id: offering.academic_program_id,
      awarding_institution_id: offering.awarding_institution_id,
      examination_authority_id: offering.examination_authority_id,
      code: offering.code,
      display_name: offering.display_name || '',
      is_active: Boolean(offering.is_active),
    });
    setOffWizard({ mode: 'edit', offering });
  }

  async function submitOffering() {
    clearAlerts();
    const isEdit = offWizard?.mode === 'edit';
    if (!isEdit && (!offDraft.code || !CODE_PATTERN.test(offDraft.code.trim().toLowerCase()))) {
      setErrorMsg('Offering code must start with a letter/digit using lowercase, digits, _ or -.');
      return;
    }
    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: offWizard.offering.id,
            display_name: normalizeNullable(offDraft.display_name),
            awarding_institution_id: offDraft.awarding_institution_id,
            examination_authority_id: offDraft.examination_authority_id,
            is_active: Boolean(offDraft.is_active),
            confirm_risky_change: Boolean(offConfirmRisk),
          }
        : {
            institution_id: offDraft.institution_id,
            academic_program_id: offDraft.academic_program_id,
            awarding_institution_id: offDraft.awarding_institution_id,
            examination_authority_id: offDraft.examination_authority_id,
            code: offDraft.code.trim().toLowerCase(),
            display_name: normalizeNullable(offDraft.display_name),
            is_active: Boolean(offDraft.is_active),
          };

      const res = await fetch('/api/admin/offerings', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save course offering.');
        return;
      }
      setOffWizard(null);
      setSelectedOfferingId(json.data.id);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Created'} offering "${json.data.code}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving offering.');
    } finally {
      setBusy(false);
    }
  }

  function openCreateAdoption(offering) {
    clearAlerts();
    setOffWizard(null);
    setLocalWizard(null);
    setAdoptConfirmRisk(false);
    setAdoptStep(1);
    const compatibleSchemes = schemes.filter(
      (s) => s.academic_program_id === offering.academic_program_id
    );
    setAdoptDraft({
      academic_scheme_id: compatibleSchemes[0]?.id || '',
      batch_start: new Date().getFullYear(),
      batch_end: '',
      is_current: true,
    });
    setAdoptWizard({ mode: 'create', offering });
  }

  function openEditAdoption(offering, adoption) {
    clearAlerts();
    setOffWizard(null);
    setLocalWizard(null);
    setAdoptConfirmRisk(false);
    setAdoptStep(1);
    setAdoptDraft({
      academic_scheme_id: adoption.academic_scheme_id,
      batch_start: adoption.batch_start,
      batch_end: adoption.batch_end ?? '',
      is_current: Boolean(adoption.is_current),
    });
    setAdoptWizard({ mode: 'edit', offering, adoption });
  }

  async function submitAdoption() {
    clearAlerts();
    const isEdit = adoptWizard?.mode === 'edit';
    const start = Number(adoptDraft.batch_start);
    if (!Number.isInteger(start) || start < 1900 || start > 2200) {
      setErrorMsg('Batch start must be an integer between 1900 and 2200.');
      return;
    }
    if (adoptDraft.batch_end !== '' && adoptDraft.batch_end !== null) {
      const end = Number(adoptDraft.batch_end);
      if (!Number.isInteger(end) || end < start) {
        setErrorMsg('Batch end must be greater than or equal to batch start.');
        return;
      }
    }

    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: adoptWizard.adoption.id,
            batch_start: start,
            batch_end:
              adoptDraft.batch_end !== '' && adoptDraft.batch_end !== null
                ? Number(adoptDraft.batch_end)
                : null,
            is_current: Boolean(adoptDraft.is_current),
            confirm_risky_change: Boolean(adoptConfirmRisk),
          }
        : {
            institution_course_offering_id: adoptWizard.offering.id,
            academic_scheme_id: adoptDraft.academic_scheme_id,
            batch_start: start,
            batch_end:
              adoptDraft.batch_end !== '' && adoptDraft.batch_end !== null
                ? Number(adoptDraft.batch_end)
                : null,
            is_current: Boolean(adoptDraft.is_current),
          };

      const res = await fetch('/api/admin/scheme-adoptions', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save scheme adoption.');
        return;
      }
      setAdoptWizard(null);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Adopted'} scheme for batch window ${formatBatchWindow(start, adoptDraft.batch_end)}.`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving scheme adoption.');
    } finally {
      setBusy(false);
    }
  }

  function openCreateLocalSubject(offering) {
    clearAlerts();
    setOffWizard(null);
    setAdoptWizard(null);
    setLocalConfirmRisk(false);
    setLocalStep(1);
    setLocalDraft({
      semester_id: adoptedSemesterOptions[0]?.id || '',
      subject_code: '',
      subject_name: '',
      subject_type: 'local_elective',
      credits: '',
      is_active: true,
    });
    setLocalWizard({ mode: 'create', offering });
  }

  function openEditLocalSubject(offering, localSubject) {
    clearAlerts();
    setOffWizard(null);
    setAdoptWizard(null);
    setLocalConfirmRisk(false);
    setLocalStep(1);
    setLocalDraft({
      semester_id: localSubject.semester_id,
      subject_code: localSubject.subject_code,
      subject_name: localSubject.subject_name,
      subject_type: localSubject.subject_type || 'local_elective',
      course_category: localSubject.course_category || '',
      credits: localSubject.credits ?? '',
      is_active: Boolean(localSubject.is_active),
    });
    setLocalWizard({ mode: 'edit', offering, localSubject });
  }

  async function submitLocalSubject() {
    clearAlerts();
    if (!localDraft.subject_code.trim() || !localDraft.subject_name.trim()) {
      setErrorMsg('Local subject code and name are required.');
      return;
    }
    const isEdit = localWizard?.mode === 'edit';
    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: localWizard.localSubject.id,
            subject_code: localDraft.subject_code.trim(),
            subject_name: localDraft.subject_name.trim(),
            subject_type: normalizeNullable(localDraft.subject_type) || 'local_elective',
            course_category: localDraft.course_category || null,
            credits: localDraft.credits === '' ? null : Number(localDraft.credits),
            is_active: Boolean(localDraft.is_active),
            confirm_risky_change: Boolean(localConfirmRisk),
          }
        : {
            institution_course_offering_id: localWizard.offering.id,
            semester_id: localDraft.semester_id,
            subject_code: localDraft.subject_code.trim(),
            subject_name: localDraft.subject_name.trim(),
            subject_type: normalizeNullable(localDraft.subject_type) || 'local_elective',
            course_category: localDraft.course_category || null,
            credits: localDraft.credits === '' ? null : Number(localDraft.credits),
            is_active: Boolean(localDraft.is_active),
          };

      const res = await fetch('/api/admin/local-subjects', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save local elective subject.');
        return;
      }
      setLocalWizard(null);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Created'} local subject "${json.data.subject_code}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving local subject.');
    } finally {
      setBusy(false);
    }
  }

  const offeringDiffRows = useMemo(() => {
    if (offWizard?.mode !== 'edit') return [];
    const instMap = new Map(institutions.map((i) => [i.id, `${i.name} (${i.code})`]));
    return buildDiffRows(offWizard.offering, offDraft, [
      { key: 'display_name', label: 'Display Name' },
      { key: 'awarding_institution_id', label: 'Awarding Institution', labelsMap: instMap },
      { key: 'examination_authority_id', label: 'Exam Authority', labelsMap: instMap },
      { key: 'is_active', label: 'Status', type: 'boolean' },
    ]);
  }, [offWizard, offDraft, institutions]);

  const adoptionDiffRows = useMemo(() => {
    if (adoptWizard?.mode !== 'edit') return [];
    return buildDiffRows(adoptWizard.adoption, adoptDraft, [
      { key: 'batch_start', label: 'Batch Start', type: 'number' },
      { key: 'batch_end', label: 'Batch End', type: 'number' },
      { key: 'is_current', label: 'Current Version', type: 'boolean' },
    ]);
  }, [adoptWizard, adoptDraft]);

  const localDiffRows = useMemo(() => {
    if (localWizard?.mode !== 'edit') return [];
    return buildDiffRows(localWizard.localSubject, localDraft, [
      { key: 'subject_code', label: 'Subject Code' },
      { key: 'subject_name', label: 'Subject Name' },
      { key: 'subject_type', label: 'Type' },
      { key: 'course_category', label: 'Course category' },
      { key: 'credits', label: 'Credits', type: 'number' },
      { key: 'is_active', label: 'Status', type: 'boolean' },
    ]);
  }, [localWizard, localDraft]);

  const compatibleSchemesForAdopt = useMemo(() => {
    if (!adoptWizard?.offering) return [];
    return schemes.filter((s) => s.academic_program_id === adoptWizard.offering.academic_program_id);
  }, [adoptWizard, schemes]);

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      {!canWriteInstitutionOwned ? (
        <div className={styles.infoBanner} role="status">
          <div className={styles.infoBannerTitle}>Read-Only Offering &amp; Subject Reference</div>
          <p className={styles.infoBannerText}>
            You are viewing your assigned institution&apos;s course offerings, adopted schemes,
            semester curricula, and local electives in read-only mode to support accurate paper uploads.
          </p>
        </div>
      ) : null}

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

      {canWriteInstitutionOwned && offWizard ? (
        <section className={styles.wizardCard} aria-label="Course offering wizard">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                {offWizard.mode === 'create'
                  ? 'Guided Create Course Offering'
                  : `Edit Offering: ${offWizard.offering.display_name || offWizard.offering.code}`}
              </h2>
              <p className={styles.panelCardSubtitle}>
                Links an academic program to an institution with explicit awarding &amp; exam authorities.
              </p>
            </div>
            <button type="button" className={styles.smallBtn} onClick={() => setOffWizard(null)}>
              Cancel
            </button>
          </div>
          <WizardStepper
            steps={
              offWizard.mode === 'create'
                ? ['1. Program & Code', '2. Authorities', '3. Review & Create']
                : ['1. Edit Offering', '2. Diff & Confirm']
            }
            activeStep={offStep}
          />
          {offStep === 1 ? (
            <div className={styles.form}>
              <div className={styles.formGrid}>
                {role === 'super_admin' && offWizard.mode === 'create' ? (
                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="off-inst">Institution *</label>
                    <select
                      id="off-inst"
                      className={styles.selectInput}
                      value={offDraft.institution_id}
                      onChange={(e) => setOffDraft((o) => ({ ...o, institution_id: e.target.value }))}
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
                  <label className={styles.label} htmlFor="off-prog">Academic Program *</label>
                  <select
                    id="off-prog"
                    className={styles.selectInput}
                    value={offDraft.academic_program_id}
                    disabled={offWizard.mode === 'edit'}
                    onChange={(e) => setOffDraft((o) => ({ ...o, academic_program_id: e.target.value }))}
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="off-code">Offering URL Code *</label>
                  <input
                    id="off-code"
                    className={styles.input}
                    value={offDraft.code}
                    disabled={offWizard.mode === 'edit'}
                    placeholder="e.g. bca"
                    onChange={(e) => setOffDraft((o) => ({ ...o, code: e.target.value.toLowerCase() }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="off-title">Display Name</label>
                  <input
                    id="off-title"
                    className={styles.input}
                    value={offDraft.display_name}
                    placeholder="e.g. Bachelor of Computer Applications (BCA)"
                    onChange={(e) => setOffDraft((o) => ({ ...o, display_name: e.target.value }))}
                  />
                </div>
              </div>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={offDraft.is_active}
                  onChange={(e) => setOffDraft((o) => ({ ...o, is_active: e.target.checked }))}
                />
                <span>Offering active</span>
              </label>
              <div className={styles.wizardFooter}>
                <span className={styles.metaSubtext}>Step 1</span>
                <button type="button" className={styles.primaryBtn} onClick={() => setOffStep(2)}>
                  {offWizard.mode === 'create' ? 'Authorities →' : 'Review Diff →'}
                </button>
              </div>
            </div>
          ) : null}

          {offStep === 2 && offWizard.mode === 'create' ? (
            <div className={styles.form}>
              <div className={styles.formGrid}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="off-award">Degree Awarding Institution *</label>
                  <select
                    id="off-award"
                    className={styles.selectInput}
                    value={offDraft.awarding_institution_id}
                    onChange={(e) =>
                      setOffDraft((o) => ({ ...o, awarding_institution_id: e.target.value }))
                    }
                  >
                    {institutions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="off-exam-auth">Examination Authority *</label>
                  <select
                    id="off-exam-auth"
                    className={styles.selectInput}
                    value={offDraft.examination_authority_id}
                    onChange={(e) =>
                      setOffDraft((o) => ({ ...o, examination_authority_id: e.target.value }))
                    }
                  >
                    {institutions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className={styles.wizardFooter}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setOffStep(1)}>
                  ← Back
                </button>
                <button type="button" className={styles.primaryBtn} onClick={() => setOffStep(3)}>
                  Review &amp; Confirm →
                </button>
              </div>
            </div>
          ) : null}

          {(offStep === 3 && offWizard.mode === 'create') ||
          (offStep === 2 && offWizard.mode === 'edit') ? (
            <div className={styles.form}>
              {offWizard.mode === 'edit' ? (
                <>
                  <DiffReviewList rows={offeringDiffRows} />
                  {!offDraft.is_active && offWizard.offering.is_active ? (
                    <div className={styles.warningBanner}>
                      <div className={styles.warningBannerTitle}>Impact Check</div>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={offConfirmRisk}
                          onChange={(e) => setOffConfirmRisk(e.target.checked)}
                        />
                        <span>Confirm changes if published papers or adoptions exist on this offering.</span>
                      </label>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className={styles.profileGrid}>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Offering Code</span>
                    <span className={styles.profileValue}>{offDraft.code}</span>
                  </div>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Display Title</span>
                    <span className={styles.profileValue}>{offDraft.display_name || '—'}</span>
                  </div>
                </div>
              )}
              <div className={styles.wizardFooter}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setOffStep(offWizard.mode === 'create' ? 2 : 1)}
                  disabled={busy}
                >
                  ← Back
                </button>
                <button type="button" className={styles.primaryBtn} onClick={submitOffering} disabled={busy}>
                  {busy ? 'Saving...' : offWizard.mode === 'create' ? 'Create Offering' : 'Confirm & Save'}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={styles.panelCard} aria-label="Course offerings">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Institution Course Offerings</h2>
            <p className={styles.panelCardSubtitle}>
              {role === 'super_admin'
                ? 'Manage offerings across any institution, or filter by institution.'
                : 'Programs offered by your assigned institution.'}
            </p>
          </div>
          {canWriteInstitutionOwned ? (
            <button
              type="button"
              className={styles.smallBtnPrimary}
              onClick={openCreateOffering}
              disabled={programs.length === 0 || institutions.length === 0}
            >
              + Add Course Offering
            </button>
          ) : null}
        </div>

        <div className={styles.filterToolbar}>
          {role === 'super_admin' ? (
            <div className={styles.filterGroup}>
              <label className={styles.label} htmlFor="off-filter-inst">Institution Filter</label>
              <select
                id="off-filter-inst"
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
              setSuccessMsg('Record permanently deleted.');
              await onRefresh?.();
            }}
          />
        ) : null}

        {visibleOfferings.filter((o) => showInactive || o.is_active).length === 0 ? (
          <div className={styles.emptyState}>
            No course offerings found for this institution scope yet.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Offering</th>
                  <th>Institution</th>
                  <th>Adoptions &amp; Local</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleOfferings
                  .filter((o) => showInactive || o.is_active)
                  .map((o) => (
                  <tr key={o.id}>
                    <td>
                      <strong>{o.display_name || o.program?.name || o.code}</strong>
                      <div className={styles.metaSubtext}>
                        <code>{o.code}</code> · Program: {o.program?.name || '—'}
                      </div>
                    </td>
                    <td>
                      <strong>{o.institution?.name || '—'}</strong>
                      <div className={styles.metaSubtext}>
                        Award: {o.awarding_institution?.short_name || o.awarding_institution?.code || '—'}
                      </div>
                    </td>
                    <td>
                      <div className={styles.depList}>
                        <span className={styles.depChip}>
                          Adoptions: {dependencies.adoptionsByOffering?.[o.id] || 0}
                        </span>
                        <span className={styles.depChip}>
                          Local Electives: {dependencies.localSubjectsByOffering?.[o.id] || 0}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={`${styles.statusBadge} ${o.is_active ? styles.statusActive : styles.statusRevoked}`}>
                        {o.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className={styles.actionRow}>
                        <button
                          type="button"
                          className={activeOffering?.id === o.id ? styles.smallBtnPrimary : styles.smallBtn}
                          onClick={() => setSelectedOfferingId(o.id)}
                        >
                          {activeOffering?.id === o.id ? 'Inspecting' : 'Adoptions & Local'}
                        </button>
                        {canWriteInstitutionOwned ? (
                          <>
                            <button type="button" className={styles.smallBtn} onClick={() => openEditOffering(o)}>
                              Edit
                            </button>
                            {!o.is_active ? (
                              <button
                                type="button"
                                className={styles.smallBtn}
                                disabled={busy}
                                onClick={() =>
                                  reactivateEntity('/api/admin/offerings', o.id, o.display_name || o.code)
                                }
                              >
                                Reactivate
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                              onClick={() => {
                                setSelectedOfferingId(o.id);
                                setDeleteTarget({
                                  endpoint: '/api/admin/offerings',
                                  id: o.id,
                                  entityLabel: 'Course Offering',
                                  expectedName: o.display_name || o.code,
                                });
                              }}
                            >
                              Delete
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {activeOffering ? (
        <section className={styles.panelCard} aria-label="Scheme adoptions and local subjects">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                Scheme Adoptions &amp; Local Electives —{' '}
                {activeOffering.institution?.short_name || activeOffering.institution?.name
                  ? `${activeOffering.institution?.short_name || activeOffering.institution?.name} · `
                  : ''}
                {activeOffering.display_name || activeOffering.code}
              </h2>
              <p className={styles.panelCardSubtitle}>
                Supports non-overlapping batch versions over time (ADR-06) plus institution-specific local electives (ADR-07).
              </p>
            </div>
            {canWriteInstitutionOwned ? (
              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={styles.smallBtnPrimary}
                  onClick={() => openCreateAdoption(activeOffering)}
                  disabled={
                    schemes.filter((s) => s.academic_program_id === activeOffering.academic_program_id)
                      .length === 0
                  }
                >
                  + Adopt Existing Scheme
                </button>
                <button
                  type="button"
                  className={styles.smallBtn}
                  onClick={() => openCreateLocalSubject(activeOffering)}
                  disabled={adoptedSemesterOptions.length === 0}
                >
                  + Add Local Subject
                </button>
              </div>
            ) : null}
          </div>

          {canWriteInstitutionOwned && adoptWizard ? (
            <div className={styles.wizardCard} style={{ marginBottom: '1rem' }}>
              <div className={styles.panelCardHeader}>
                <h3 className={styles.panelCardTitle}>
                  {adoptWizard.mode === 'create'
                    ? 'Guided Adopt Existing Scheme'
                    : 'Edit Scheme Adoption Batch Range'}
                </h3>
                <button type="button" className={styles.smallBtn} onClick={() => setAdoptWizard(null)}>
                  Cancel
                </button>
              </div>
              <WizardStepper
                steps={
                  adoptWizard.mode === 'create'
                    ? ['1. Select Scheme & Batch Range', '2. Preview Scheme Curriculum & Confirm']
                    : ['1. Edit Batch Bounds', '2. Diff & Confirm']
                }
                activeStep={adoptStep}
              />
              {adoptStep === 1 ? (
                <div className={styles.form}>
                  <div className={styles.formGrid}>
                    {adoptWizard.mode === 'create' ? (
                      <div className={styles.fieldGroup}>
                        <label className={styles.label} htmlFor="adopt-scheme">
                          Existing Global Scheme (Filtered to {activeOffering.program?.name}) *
                        </label>
                        <select
                          id="adopt-scheme"
                          className={styles.selectInput}
                          value={adoptDraft.academic_scheme_id}
                          onChange={(e) =>
                            setAdoptDraft((a) => ({ ...a, academic_scheme_id: e.target.value }))
                          }
                        >
                          {compatibleSchemesForAdopt.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.code}) — Authored by {s.authority?.short_name || s.authority?.name || 'Authority'}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="adopt-start">Batch Start Year *</label>
                      <input
                        id="adopt-start"
                        type="number"
                        className={styles.input}
                        value={adoptDraft.batch_start}
                        onChange={(e) => setAdoptDraft((a) => ({ ...a, batch_start: e.target.value }))}
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="adopt-end">Batch End Year (blank = ongoing)</label>
                      <input
                        id="adopt-end"
                        type="number"
                        className={styles.input}
                        value={adoptDraft.batch_end}
                        onChange={(e) => setAdoptDraft((a) => ({ ...a, batch_end: e.target.value }))}
                      />
                      <span className={styles.metaSubtext}>
                        Multiple versions cannot overlap batch years (ADR-06 enforced in DB).
                      </span>
                    </div>
                  </div>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={adoptDraft.is_current}
                      onChange={(e) => setAdoptDraft((a) => ({ ...a, is_current: e.target.checked }))}
                    />
                    <span>Mark as currently active batch version (prior versions remain visible per D4)</span>
                  </label>
                  <div className={styles.wizardFooter}>
                    <span className={styles.metaSubtext}>Step 1 of 2</span>
                    <button type="button" className={styles.primaryBtn} onClick={() => setAdoptStep(2)}>
                      Preview Curriculum →
                    </button>
                  </div>
                </div>
              ) : (
                <div className={styles.form}>
                  {adoptWizard.mode === 'create' ? (
                    <>
                      <div className={styles.infoBanner}>
                        <div className={styles.infoBannerTitle}>
                          Scheme Preview: {previewedAdoptionScheme?.name || '—'}
                        </div>
                        <p className={styles.infoBannerText}>
                          Authored by {previewedAdoptionScheme?.authority?.name || '—'} · Adoption
                          Window: {formatBatchWindow(adoptDraft.batch_start, adoptDraft.batch_end)} ·{' '}
                          {previewedAdoptionTree.length} semester(s) defined
                        </p>
                      </div>
                      {previewedAdoptionTree.length === 0 ? (
                        <div className={styles.emptyState}>
                          This global scheme currently has no semesters/subjects seeded yet.
                        </div>
                      ) : (
                        <div className={styles.treeList}>
                          {previewedAdoptionTree.map((sem) => (
                            <div key={sem.id} className={styles.semesterCard}>
                              <strong>{sem.name}</strong>
                              <span className={styles.metaSubtext}>
                                {sem.subjects.length === 0
                                  ? 'No core subjects yet'
                                  : sem.subjects.map((s) => `${s.subject_code} (${s.subject_name})`).join(', ')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <DiffReviewList rows={adoptionDiffRows} />
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={adoptConfirmRisk}
                          onChange={(e) => setAdoptConfirmRisk(e.target.checked)}
                        />
                        <span>Confirm batch change if published papers exist for this adopted scheme.</span>
                      </label>
                    </>
                  )}
                  <div className={styles.wizardFooter}>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setAdoptStep(1)} disabled={busy}>
                      ← Back
                    </button>
                    <button type="button" className={styles.primaryBtn} onClick={submitAdoption} disabled={busy}>
                      {busy ? 'Saving...' : adoptWizard.mode === 'create' ? 'Confirm Adoption' : 'Save Batch Changes'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {canWriteInstitutionOwned && localWizard ? (
            <div className={styles.wizardCard} style={{ marginBottom: '1rem' }}>
              <div className={styles.panelCardHeader}>
                <h3 className={styles.panelCardTitle}>
                  {localWizard.mode === 'create'
                    ? 'Add Institution Local Elective'
                    : `Edit Local Elective: ${localWizard.localSubject.subject_code}`}
                </h3>
                <button type="button" className={styles.smallBtn} onClick={() => setLocalWizard(null)}>
                  Cancel
                </button>
              </div>
              <WizardStepper
                steps={['1. Elective Details', localWizard.mode === 'create' ? '2. Confirm Add' : '2. Diff & Impact']}
                activeStep={localStep}
              />
              {localStep === 1 ? (
                <div className={styles.form}>
                  <div className={styles.formGrid}>
                    {localWizard.mode === 'create' ? (
                      <div className={styles.fieldGroup}>
                        <label className={styles.label} htmlFor="loc-sem">Adopted academic period *</label>
                        <select
                          id="loc-sem"
                          className={styles.selectInput}
                          value={localDraft.semester_id}
                          onChange={(e) => setLocalDraft((l) => ({ ...l, semester_id: e.target.value }))}
                        >
                          {adoptedSemesterOptions.map((sem) => (
                            <option key={sem.id} value={sem.id}>
                              {sem.schemeName} — {sem.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="loc-code">Subject Code *</label>
                      <input
                        id="loc-code"
                        className={styles.input}
                        value={localDraft.subject_code}
                        placeholder="e.g. ELEC-401"
                        onChange={(e) => setLocalDraft((l) => ({ ...l, subject_code: e.target.value }))}
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="loc-name">Subject Name *</label>
                      <input
                        id="loc-name"
                        className={styles.input}
                        value={localDraft.subject_name}
                        placeholder="e.g. Applied Cloud Systems"
                        onChange={(e) => setLocalDraft((l) => ({ ...l, subject_name: e.target.value }))}
                      />
                    </div>
                    <label className={styles.fieldGroup}>
                      Course category
                      <select className={styles.selectInput} value={localDraft.course_category || ''}
                        onChange={e => setLocalDraft(old => ({ ...old, course_category: e.target.value }))}>
                        <option value="">Unspecified</option>
                        {COURSE_CATEGORIES.map(code => <option key={code} value={code}>{code}</option>)}
                      </select>
                    </label>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="loc-credits">Credits</label>
                      <input
                        id="loc-credits"
                        type="number"
                        step="0.5"
                        min={0}
                        className={styles.input}
                        value={localDraft.credits}
                        onChange={(e) => setLocalDraft((l) => ({ ...l, credits: e.target.value }))}
                      />
                    </div>
                  </div>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={localDraft.is_active}
                      onChange={(e) => setLocalDraft((l) => ({ ...l, is_active: e.target.checked }))}
                    />
                    <span>Local elective active</span>
                  </label>
                  <div className={styles.wizardFooter}>
                    <span className={styles.metaSubtext}>Step 1 of 2</span>
                    <button type="button" className={styles.primaryBtn} onClick={() => setLocalStep(2)}>
                      Continue →
                    </button>
                  </div>
                </div>
              ) : (
                <div className={styles.form}>
                  {localWizard.mode === 'edit' ? (
                    <>
                      <DiffReviewList rows={localDiffRows} />
                      {!localDraft.is_active &&
                      localWizard.localSubject.is_active &&
                      ((dependencies.publishedByLocalSubject?.[localWizard.localSubject.id] || 0) +
                        (dependencies.groupsByLocalSubject?.[localWizard.localSubject.id] || 0) >
                        0) ? (
                        <div className={styles.warningBanner}>
                          <div className={styles.warningBannerTitle}>Published Paper Warning</div>
                          <label className={styles.checkboxRow}>
                            <input
                              type="checkbox"
                              checked={localConfirmRisk}
                              onChange={(e) => setLocalConfirmRisk(e.target.checked)}
                            />
                            <span>Confirm deactivating local elective linked to papers/groups.</span>
                          </label>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className={styles.infoBanner}>
                      <div className={styles.infoBannerTitle}>Ready to Register Local Elective</div>
                      <p className={styles.infoBannerText}>
                        {localDraft.subject_code} — {localDraft.subject_name}
                      </p>
                    </div>
                  )}
                  <div className={styles.wizardFooter}>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setLocalStep(1)} disabled={busy}>
                      ← Back
                    </button>
                    <button type="button" className={styles.primaryBtn} onClick={submitLocalSubject} disabled={busy}>
                      {busy ? 'Saving...' : localWizard.mode === 'create' ? 'Add Local Subject' : 'Confirm & Save'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          <div style={{ display: 'grid', gap: '1rem' }}>
            <div>
              <h3 className={styles.panelCardTitle} style={{ fontSize: '0.96rem', marginBottom: '0.5rem' }}>
                Adopted Scheme Versions ({activeOfferingAdoptions.length})
              </h3>
              {activeOfferingAdoptions.length === 0 ? (
                <div className={styles.emptyState}>
                  No curriculum scheme adopted for this offering yet.
                </div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.adminTable}>
                    <thead>
                      <tr>
                        <th>Scheme</th>
                        <th>Batch Range</th>
                        <th>Version Status</th>
                        {canWriteInstitutionOwned ? <th>Actions</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {activeOfferingAdoptions.map((ad) => (
                        <tr key={ad.id}>
                          <td>
                            <strong>{ad.scheme?.name || ad.academic_scheme_id}</strong>
                            <div className={styles.metaSubtext}>
                              <code>{ad.scheme?.code || ''}</code> · Authored by{' '}
                              {ad.scheme?.authority?.short_name || ad.scheme?.authority?.name || '—'}
                            </div>
                          </td>
                          <td>{formatBatchWindow(ad.batch_start, ad.batch_end)}</td>
                          <td>
                            <span
                              className={`${styles.statusBadge} ${
                                ad.is_current ? styles.statusActive : styles.statusRevoked
                              }`}
                            >
                              {ad.is_current ? 'Current Batch' : 'Historical (D4)'}
                            </span>
                          </td>
                          {canWriteInstitutionOwned ? (
                            <td>
                              <div className={styles.actionRow}>
                                <button
                                  type="button"
                                  className={styles.smallBtn}
                                  onClick={() => openEditAdoption(activeOffering, ad)}
                                >
                                  Edit Batch
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                  onClick={() =>
                                    setDeleteTarget({
                                      endpoint: '/api/admin/scheme-adoptions',
                                      id: ad.id,
                                      entityLabel: 'Scheme Adoption',
                                      expectedName: ad.scheme?.name || ad.scheme?.code || String(ad.batch_start),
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
            </div>

            <div>
              <h3 className={styles.panelCardTitle} style={{ fontSize: '0.96rem', marginBottom: '0.5rem' }}>
                Local Electives ({activeOfferingLocalSubjects.length})
              </h3>
              {activeOfferingLocalSubjects.length === 0 ? (
                <div className={styles.emptyState}>
                  No local elective subjects defined for this offering yet.
                </div>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.adminTable}>
                    <thead>
                      <tr>
                        <th>Subject</th>
                        <th>Semester</th>
                        <th>Papers / Groups</th>
                        <th>Status</th>
                        {canWriteInstitutionOwned ? <th>Actions</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {activeOfferingLocalSubjects
                        .filter((ls) => showInactive || ls.is_active)
                        .map((ls) => (
                        <tr key={ls.id}>
                          <td>
                            <strong>{ls.subject_code}</strong> — {ls.subject_name}
                            <div className={styles.metaSubtext}>
                              {ls.course_category && `${ls.course_category} · `}{ls.subject_type} · {ls.credits ?? '—'} credits
                            </div>
                          </td>
                          <td>{ls.semester?.name || '—'}</td>
                          <td>
                            <div className={styles.depList}>
                              <span className={styles.depChip}>
                                Published: {dependencies.publishedByLocalSubject?.[ls.id] || 0}
                              </span>
                              <span className={styles.depChip}>
                                Groups: {dependencies.groupsByLocalSubject?.[ls.id] || 0}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`${styles.statusBadge} ${
                                ls.is_active ? styles.statusActive : styles.statusRevoked
                              }`}
                            >
                              {ls.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          {canWriteInstitutionOwned ? (
                            <td>
                              <div className={styles.actionRow}>
                                <button
                                  type="button"
                                  className={styles.smallBtn}
                                  onClick={() => openEditLocalSubject(activeOffering, ls)}
                                >
                                  Edit
                                </button>
                                {!ls.is_active ? (
                                  <button
                                    type="button"
                                    className={styles.smallBtn}
                                    disabled={busy}
                                    onClick={() =>
                                      reactivateEntity('/api/admin/local-subjects', ls.id, ls.subject_name)
                                    }
                                  >
                                    Reactivate
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                  onClick={() =>
                                    setDeleteTarget({
                                      endpoint: '/api/admin/local-subjects',
                                      id: ls.id,
                                      entityLabel: 'Local Elective Subject',
                                      expectedName: ls.subject_name,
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
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
