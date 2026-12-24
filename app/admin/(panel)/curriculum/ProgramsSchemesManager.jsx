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
import SchemeEvidence from './SchemeEvidence.jsx';
import { COURSE_CATEGORIES, periodLabel } from '../../../../lib/admin/academic-fields.mjs';

function PeriodType({ value, onChange }) {
  return (
    <label className={styles.fieldGroup}>
      Academic period
      <select className={styles.selectInput} value={value} onChange={event => onChange(event.target.value)}>
        <option value="semester">Semester</option>
        <option value="annual_part">Annual part</option>
        <option value="coursework">Coursework</option>
      </select>
    </label>
  );
}

export default function ProgramsSchemesManager({
  canWriteGlobal = false,
  institutions = [],
  programs = [],
  schemes = [],
  semesters = [],
  schemeSubjects = [],
  dependencies = {},
  onRefresh,
}) {
  const [selectedSchemeId, setSelectedSchemeId] = useState(schemes[0]?.id || '');

  // Program wizard states: null | { mode: 'create' } | { mode: 'edit', program }
  const [progWizard, setProgWizard] = useState(null);
  const [progStep, setProgStep] = useState(1);
  const [progDraft, setProgDraft] = useState({
    code: '',
    name: '',
    award_name: '',
    degree_level: '',
    description: '',
    is_active: true,
  });
  const [progConfirmRisk, setProgConfirmRisk] = useState(false);

  // Scheme wizard states: null | { mode: 'create' } | { mode: 'edit', scheme }
  const [schemeWizard, setSchemeWizard] = useState(null);
  const [schemeStep, setSchemeStep] = useState(1);
  const [schemeDraft, setSchemeDraft] = useState({
    code: '',
    name: '',
    academic_program_id: programs[0]?.id || '',
    authority_institution_id: institutions[0]?.id || '',
    effective_batch_start: new Date().getFullYear(),
    effective_batch_end: '',
    description: '',
    is_active: true,
    initial_semesters_count: '0',
  });
  const [schemeConfirmRisk, setSchemeConfirmRisk] = useState(false);

  // Subject wizard states: null | { mode: 'create', schemeId } | { mode: 'edit', subject }
  const [subjWizard, setSubjWizard] = useState(null);
  const [subjStep, setSubjStep] = useState(1);
  const [subjDraft, setSubjDraft] = useState({
    semester_number: 1,
    subject_code: '',
    subject_name: '',
    subject_type: 'theory',
    credits: '4',
    syllabus_unit_count: '',
    is_active: true,
  });
  const [subjConfirmRisk, setSubjConfirmRisk] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function reactivateItem(endpoint, id, label) {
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

  // Add/Rename explicit semester
  const [newSemNumber, setNewSemNumber] = useState('1');
  const [newPeriodKind, setNewPeriodKind] = useState('semester');
  const [newSemName, setNewSemName] = useState('');
  const [editingSemId, setEditingSemId] = useState(null);
  const [editingSemName, setEditingSemName] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedScheme = useMemo(
    () => schemes.find((s) => s.id === selectedSchemeId) || schemes[0] || null,
    [schemes, selectedSchemeId]
  );

  const selectedTree = useMemo(
    () =>
      selectedScheme
        ? groupSchemeStructure(selectedScheme.id, semesters, schemeSubjects)
        : [],
    [selectedScheme, semesters, schemeSubjects]
  );

  const authorityInstitutions = useMemo(() => {
    const preferred = institutions.filter(
      (i) => i.institution_type === 'university' || i.institution_type === 'autonomous_college'
    );
    return preferred.length > 0 ? preferred : institutions;
  }, [institutions]);

  function clearAlerts() {
    setErrorMsg('');
    setSuccessMsg('');
  }

  function openCreateProgram() {
    clearAlerts();
    setSchemeWizard(null);
    setSubjWizard(null);
    setProgConfirmRisk(false);
    setProgStep(1);
    setProgDraft({
      code: '',
      name: '',
      award_name: '',
      degree_level: 'Undergraduate',
      description: '',
      is_active: true,
    });
    setProgWizard({ mode: 'create' });
  }

  function openEditProgram(program) {
    clearAlerts();
    setSchemeWizard(null);
    setSubjWizard(null);
    setProgConfirmRisk(false);
    setProgStep(1);
    setProgDraft({
      code: program.code,
      name: program.name || '',
      award_name: program.award_name || '',
      degree_level: program.degree_level || '',
      description: program.description || '',
      is_active: Boolean(program.is_active),
    });
    setProgWizard({ mode: 'edit', program });
  }

  async function submitProgram() {
    clearAlerts();
    const isEdit = progWizard?.mode === 'edit';
    if (!isEdit && (!progDraft.code || !CODE_PATTERN.test(progDraft.code.trim().toLowerCase()))) {
      setErrorMsg('Program code must start with a letter/digit using lowercase, digits, _ or -.');
      return;
    }
    if (!progDraft.name.trim()) {
      setErrorMsg('Program name is required.');
      return;
    }

    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: progWizard.program.id,
            name: progDraft.name.trim(),
            award_name: normalizeNullable(progDraft.award_name),
            degree_level: normalizeNullable(progDraft.degree_level),
            description: normalizeNullable(progDraft.description),
            is_active: Boolean(progDraft.is_active),
            confirm_risky_change: Boolean(progConfirmRisk),
          }
        : {
            code: progDraft.code.trim().toLowerCase(),
            name: progDraft.name.trim(),
            award_name: normalizeNullable(progDraft.award_name),
            degree_level: normalizeNullable(progDraft.degree_level),
            description: normalizeNullable(progDraft.description),
            is_active: Boolean(progDraft.is_active),
          };

      const res = await fetch('/api/admin/programs', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save academic program.');
        return;
      }
      setProgWizard(null);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Created'} program "${json.data.name}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving program.');
    } finally {
      setBusy(false);
    }
  }

  function openCreateScheme() {
    clearAlerts();
    setProgWizard(null);
    setSubjWizard(null);
    setSchemeConfirmRisk(false);
    setSchemeStep(1);
    setSchemeDraft({
      code: '',
      name: '',
      academic_program_id: programs[0]?.id || '',
      authority_institution_id: authorityInstitutions[0]?.id || '',
      effective_batch_start: new Date().getFullYear(),
      effective_batch_end: '',
      description: '',
      is_active: true,
      initial_semesters_count: '6',
      period_kind: 'semester',
    });
    setSchemeWizard({ mode: 'create' });
  }

  function openEditScheme(scheme) {
    clearAlerts();
    setProgWizard(null);
    setSubjWizard(null);
    setSchemeConfirmRisk(false);
    setSchemeStep(1);
    setSchemeDraft({
      policy_framework: scheme.policy_framework,
      credit_mechanism: scheme.credit_mechanism,
      curriculum_framework: scheme.curriculum_framework,
      normal_duration_years: scheme.normal_duration_years,
      max_duration_years: scheme.max_duration_years,
      source_documents: scheme.source_documents,
      verification_status: scheme.verification_status,
      code: scheme.code,
      name: scheme.name || '',
      academic_program_id: scheme.academic_program_id,
      authority_institution_id: scheme.authority_institution_id,
      effective_batch_start: scheme.effective_batch_start,
      effective_batch_end: scheme.effective_batch_end ?? '',
      description: scheme.description || '',
      is_active: Boolean(scheme.is_active),
      initial_semesters_count: '0',
    });
    setSchemeWizard({ mode: 'edit', scheme });
  }

  function validateSchemeStep1() {
    const isEdit = schemeWizard?.mode === 'edit';
    if (!isEdit && (!schemeDraft.code || !CODE_PATTERN.test(schemeDraft.code.trim().toLowerCase()))) {
      return 'Scheme code must start with a letter/digit using lowercase, digits, _ or -.';
    }
    if (!schemeDraft.name.trim()) return 'Scheme name is required.';
    if (!schemeDraft.academic_program_id) return 'Select an academic program.';
    if (!schemeDraft.authority_institution_id) return 'Select an authority institution.';
    const start = Number(schemeDraft.effective_batch_start);
    for (const value of [schemeDraft.normal_duration_years, schemeDraft.max_duration_years]) {
      if (value && (!Number.isInteger(Number(value)) || Number(value) < 1)) return 'Use positive whole years for programme duration.';
    }
    if (!Number.isInteger(start) || start < 1900 || start > 2200) {
      return 'Effective batch start must be a valid year (1900–2200).';
    }
    if (schemeDraft.effective_batch_end !== '' && schemeDraft.effective_batch_end !== null) {
      const end = Number(schemeDraft.effective_batch_end);
      if (!Number.isInteger(end) || end < start) {
        return 'Effective batch end must be greater than or equal to batch start.';
      }
    }
    return '';
  }

  async function submitScheme() {
    clearAlerts();
    const err = validateSchemeStep1();
    if (err) {
      setErrorMsg(err);
      return;
    }

    const isEdit = schemeWizard?.mode === 'edit';
    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: schemeWizard.scheme.id,
            name: schemeDraft.name.trim(),
            authority_institution_id: schemeDraft.authority_institution_id,
            effective_batch_start: Number(schemeDraft.effective_batch_start),
            effective_batch_end:
              schemeDraft.effective_batch_end !== '' && schemeDraft.effective_batch_end !== null
                ? Number(schemeDraft.effective_batch_end)
                : null,
            description: normalizeNullable(schemeDraft.description),
            is_active: Boolean(schemeDraft.is_active),
            confirm_risky_change: Boolean(schemeConfirmRisk),
          }
        : {
            code: schemeDraft.code.trim().toLowerCase(),
            name: schemeDraft.name.trim(),
            academic_program_id: schemeDraft.academic_program_id,
            authority_institution_id: schemeDraft.authority_institution_id,
            effective_batch_start: Number(schemeDraft.effective_batch_start),
            effective_batch_end:
              schemeDraft.effective_batch_end !== '' && schemeDraft.effective_batch_end !== null
                ? Number(schemeDraft.effective_batch_end)
                : null,
            description: normalizeNullable(schemeDraft.description),
            is_active: Boolean(schemeDraft.is_active),
          };

      Object.assign(payload, {
        policy_framework: normalizeNullable(schemeDraft.policy_framework),
        credit_mechanism: normalizeNullable(schemeDraft.credit_mechanism),
        curriculum_framework: normalizeNullable(schemeDraft.curriculum_framework),
        normal_duration_years: Number(schemeDraft.normal_duration_years) || null,
        max_duration_years: Number(schemeDraft.max_duration_years) || null,
        source_documents: schemeDraft.source_documents || [],
        verification_status: schemeDraft.verification_status || 'unverified',
      });
      const res = await fetch('/api/admin/schemes', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save academic scheme.');
        return;
      }

      if (!isEdit) {
        const semCount = Math.min(Math.max(Number(schemeDraft.initial_semesters_count) || 0, 0), 12);
        for (let n = 1; n <= semCount; n += 1) {
          const created = await fetch('/api/admin/semesters', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              academic_scheme_id: json.data.id,
              semester_number: n,
              period_kind: schemeDraft.period_kind,
              name: periodLabel(schemeDraft.period_kind, n),
              display_order: n,
            }),
          });
          if (!created.ok) {
            setSelectedSchemeId(json.data.id);
            setSchemeWizard(null);
            await onRefresh();
            setErrorMsg(`Scheme saved. Add the remaining academic periods starting at ${n}.`);
            return;
          }
        }
        setSelectedSchemeId(json.data.id);
      }

      setSchemeWizard(null);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Created'} scheme "${json.data.name}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving academic scheme.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSemester(event) {
    event.preventDefault();
    if (!selectedScheme) return;
    clearAlerts();
    setBusy(true);
    try {
      const semNum = Number(newSemNumber);
      const res = await fetch('/api/admin/semesters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academic_scheme_id: selectedScheme.id,
          semester_number: semNum,
          period_kind: newPeriodKind,
          name: newSemName.trim() || periodLabel(newPeriodKind, semNum),
          display_order: semNum,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to add semester.');
        return;
      }
      setNewSemName('');
      setNewSemNumber(String(semNum + 1));
      setSuccessMsg(`Added "${json.data.name}" to ${selectedScheme.name}.`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error creating semester.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSemesterName(semId) {
    clearAlerts();
    if (!editingSemName.trim()) {
      setErrorMsg('Semester display name cannot be empty.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/semesters', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: semId, name: editingSemName.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to update semester.');
        return;
      }
      setEditingSemId(null);
      setSuccessMsg(`Renamed semester to "${json.data.name}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error updating semester.');
    } finally {
      setBusy(false);
    }
  }

  function openCreateSubject(semesterNumber = 1) {
    clearAlerts();
    setProgWizard(null);
    setSchemeWizard(null);
    setSubjConfirmRisk(false);
    setSubjStep(1);
    setSubjDraft({
      semester_number: semesterNumber,
      subject_code: '',
      subject_name: '',
      subject_type: 'theory',
      credits: '',
      syllabus_unit_count: '',
      is_active: true,
    });
    setSubjWizard({ mode: 'create', schemeId: selectedScheme.id });
  }

  function openEditSubject(subject) {
    clearAlerts();
    setProgWizard(null);
    setSchemeWizard(null);
    setSubjConfirmRisk(false);
    setSubjStep(1);
    setSubjDraft({
      semester_number: selectedTree.find(period => period.id === subject.semester_id)?.semester_number || 1,
      subject_code: subject.subject_code || '',
      subject_name: subject.subject_name || '',
      subject_type: subject.subject_type || 'theory',
      course_category: subject.course_category || '',
      credits: subject.credits ?? '',
      syllabus_unit_count: subject.syllabus_unit_count ?? '',
      is_active: Boolean(subject.is_active),
    });
    setSubjWizard({ mode: 'edit', subject });
  }

  async function submitSubject() {
    clearAlerts();
    if (!subjDraft.subject_code.trim() || !subjDraft.subject_name.trim()) {
      setErrorMsg('Subject code and subject name are required.');
      return;
    }
    const isEdit = subjWizard?.mode === 'edit';
    setBusy(true);
    try {
      const payload = isEdit
        ? {
            id: subjWizard.subject.id,
            subject_code: subjDraft.subject_code.trim(),
            subject_name: subjDraft.subject_name.trim(),
            subject_type: normalizeNullable(subjDraft.subject_type) || 'theory',
            course_category: subjDraft.course_category || null,
            credits: subjDraft.credits === '' ? null : Number(subjDraft.credits),
            syllabus_unit_count:
              subjDraft.syllabus_unit_count === '' ? null : Number(subjDraft.syllabus_unit_count),
            is_active: Boolean(subjDraft.is_active),
            confirm_risky_change: Boolean(subjConfirmRisk),
          }
        : {
            academic_scheme_id: subjWizard.schemeId,
            semester_number: Number(subjDraft.semester_number),
            period_kind: selectedTree.find(period => period.semester_number === Number(subjDraft.semester_number))?.period_kind || selectedTree[0]?.period_kind || 'semester',
            subject_code: subjDraft.subject_code.trim(),
            subject_name: subjDraft.subject_name.trim(),
            subject_type: normalizeNullable(subjDraft.subject_type) || 'theory',
            course_category: subjDraft.course_category || null,
            credits: subjDraft.credits === '' ? null : Number(subjDraft.credits),
            syllabus_unit_count:
              subjDraft.syllabus_unit_count === '' ? null : Number(subjDraft.syllabus_unit_count),
            is_active: Boolean(subjDraft.is_active),
          };

      const res = await fetch('/api/admin/subjects', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to save scheme subject.');
        return;
      }
      setSubjWizard(null);
      setSuccessMsg(`${isEdit ? 'Updated' : 'Added'} subject "${json.data.subject_code}".`);
      await onRefresh();
    } catch {
      setErrorMsg('Network error saving subject.');
    } finally {
      setBusy(false);
    }
  }

  const programDiffRows = useMemo(() => {
    if (progWizard?.mode !== 'edit') return [];
    return buildDiffRows(progWizard.program, progDraft, [
      { key: 'name', label: 'Program Name' },
      { key: 'award_name', label: 'Award Short Name' },
      { key: 'degree_level', label: 'Degree Level' },
      { key: 'description', label: 'Description' },
      { key: 'is_active', label: 'Status', type: 'boolean' },
    ]);
  }, [progWizard, progDraft]);

  const schemeDiffRows = useMemo(() => {
    if (schemeWizard?.mode !== 'edit') return [];
    const instMap = new Map(institutions.map((i) => [i.id, `${i.name} (${i.code})`]));
    return buildDiffRows(schemeWizard.scheme, schemeDraft, [
      { key: 'name', label: 'Scheme Name' },
      { key: 'policy_framework', label: 'Policy framework' },
      { key: 'credit_mechanism', label: 'Credit mechanism' },
      { key: 'curriculum_framework', label: 'Curriculum framework' },
      { key: 'normal_duration_years', label: 'Normal duration', type: 'number' },
      { key: 'max_duration_years', label: 'Maximum duration', type: 'number' },
      { key: 'verification_status', label: 'Verification' },
      { key: 'authority_institution_id', label: 'Authority Institution', labelsMap: instMap },
      { key: 'effective_batch_start', label: 'Batch Start', type: 'number' },
      { key: 'effective_batch_end', label: 'Batch End', type: 'number' },
      { key: 'description', label: 'Description' },
      { key: 'is_active', label: 'Status', type: 'boolean' },
    ]);
  }, [schemeWizard, schemeDraft, institutions]);

  const subjectDiffRows = useMemo(() => {
    if (subjWizard?.mode !== 'edit') return [];
    return buildDiffRows(subjWizard.subject, subjDraft, [
      { key: 'subject_code', label: 'Subject Code' },
      { key: 'subject_name', label: 'Subject Name' },
      { key: 'subject_type', label: 'Subject Type' },
      { key: 'course_category', label: 'Course category' },
      { key: 'credits', label: 'Credits', type: 'number' },
      { key: 'syllabus_unit_count', label: 'Syllabus Units', type: 'number' },
      { key: 'is_active', label: 'Status', type: 'boolean' },
    ]);
  }, [subjWizard, subjDraft]);

  const schemeDeactivationImpact = useMemo(() => {
    if (schemeWizard?.mode !== 'edit') return false;
    const s = schemeWizard.scheme;
    const adoptions = dependencies.adoptionsByScheme?.[s.id] || 0;
    const pubs = dependencies.publishedByScheme?.[s.id] || 0;
    const grps = dependencies.groupsByScheme?.[s.id] || 0;
    const hasLinks = adoptions + pubs + grps > 0;
    const batchNarrowed =
      Number(schemeDraft.effective_batch_start) > s.effective_batch_start ||
      (schemeDraft.effective_batch_end !== '' &&
        schemeDraft.effective_batch_end !== null &&
        (s.effective_batch_end === null || Number(schemeDraft.effective_batch_end) < s.effective_batch_end));
    return hasLinks && ((s.is_active && !schemeDraft.is_active) || batchNarrowed);
  }, [schemeWizard, schemeDraft, dependencies]);

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      {!canWriteGlobal ? (
        <div className={styles.infoBanner} role="status">
          <div className={styles.infoBannerTitle}>Read-Only Global Curriculum Catalogue</div>
          <p className={styles.infoBannerText}>
            Academic programs, authority-owned schemes, semesters, and core scheme subjects are
            maintained by the founder (<code>super_admin</code>). Use this catalogue reference to
            preview schemes before adopting them or when uploading papers.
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

      {canWriteGlobal && progWizard ? (
        <section className={styles.wizardCard} aria-label="Academic program wizard">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                {progWizard.mode === 'create'
                  ? 'Guided Create Academic Program'
                  : `Edit Program: ${progWizard.program.name}`}
              </h2>
              <p className={styles.panelCardSubtitle}>
                Global program catalogue (<code>academic_programs</code>). Program code is permanent.
              </p>
            </div>
            <button type="button" className={styles.smallBtn} onClick={() => setProgWizard(null)}>
              Cancel
            </button>
          </div>
          <WizardStepper
            steps={['1. Program Details', progWizard.mode === 'create' ? '2. Review & Create' : '2. Diff & Confirm']}
            activeStep={progStep}
          />
          {progStep === 1 ? (
            <div className={styles.form}>
              <div className={styles.formGrid}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="prog-code">Program Code *</label>
                  <input
                    id="prog-code"
                    className={styles.input}
                    value={progDraft.code}
                    disabled={progWizard.mode === 'edit'}
                    placeholder="e.g. bca"
                    onChange={(e) => setProgDraft((p) => ({ ...p, code: e.target.value.toLowerCase() }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="prog-name">Full Program Name *</label>
                  <input
                    id="prog-name"
                    className={styles.input}
                    value={progDraft.name}
                    placeholder="e.g. Bachelor of Computer Applications"
                    onChange={(e) => setProgDraft((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="prog-award">Award Short Name</label>
                  <input
                    id="prog-award"
                    className={styles.input}
                    value={progDraft.award_name}
                    placeholder="e.g. BCA"
                    onChange={(e) => setProgDraft((p) => ({ ...p, award_name: e.target.value }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="prog-degree">Degree Level</label>
                  <input
                    id="prog-degree"
                    className={styles.input}
                    value={progDraft.degree_level}
                    placeholder="Undergraduate / Postgraduate"
                    onChange={(e) => setProgDraft((p) => ({ ...p, degree_level: e.target.value }))}
                  />
                </div>
              </div>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={progDraft.is_active}
                  onChange={(e) => setProgDraft((p) => ({ ...p, is_active: e.target.checked }))}
                />
                <span>Program active</span>
              </label>
              <div className={styles.wizardFooter}>
                <span className={styles.metaSubtext}>Step 1 of 2</span>
                <button type="button" className={styles.primaryBtn} onClick={() => setProgStep(2)}>
                  Continue →
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.form}>
              {progWizard.mode === 'edit' ? (
                <>
                  <DiffReviewList rows={programDiffRows} />
                  {!progDraft.is_active &&
                  progWizard.program.is_active &&
                  ((dependencies.schemesByProgram?.[progWizard.program.id] || 0) +
                    (dependencies.offeringsByProgram?.[progWizard.program.id] || 0) +
                    (dependencies.publishedByProgram?.[progWizard.program.id] || 0) >
                    0) ? (
                    <div className={styles.warningBanner}>
                      <div className={styles.warningBannerTitle}>Impact Warning</div>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={progConfirmRisk}
                          onChange={(e) => setProgConfirmRisk(e.target.checked)}
                        />
                        <span>Confirm deactivating program referenced by schemes/offerings/papers.</span>
                      </label>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className={styles.profileGrid}>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Code</span>
                    <span className={styles.profileValue}>{progDraft.code}</span>
                  </div>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Name</span>
                    <span className={styles.profileValue}>{progDraft.name}</span>
                  </div>
                </div>
              )}
              <div className={styles.wizardFooter}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setProgStep(1)} disabled={busy}>
                  ← Back
                </button>
                <button type="button" className={styles.primaryBtn} onClick={submitProgram} disabled={busy}>
                  {busy ? 'Saving...' : progWizard.mode === 'create' ? 'Create Program' : 'Confirm & Save'}
                </button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {canWriteGlobal && schemeWizard ? (
        <section className={styles.wizardCard} aria-label="Academic scheme wizard">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                {schemeWizard.mode === 'create'
                  ? 'Guided Create Academic Scheme'
                  : `Edit Scheme: ${schemeWizard.scheme.name}`}
              </h2>
              <p className={styles.panelCardSubtitle}>
                Schemes belong to an awarding authority university/institution and a single academic program.
              </p>
            </div>
            <button type="button" className={styles.smallBtn} onClick={() => setSchemeWizard(null)}>
              Cancel
            </button>
          </div>
          <WizardStepper
            steps={
              schemeWizard.mode === 'create'
                ? ['1. Authority & Program', '2. Initial Semesters', '3. Review & Create']
                : ['1. Edit Scheme Fields', '2. Diff & Impact Review']
            }
            activeStep={schemeStep}
          />

          {schemeStep === 1 ? (
            <div className={styles.form}>
              <div className={styles.formGrid}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="sch-code">Scheme Code *</label>
                  <input
                    id="sch-code"
                    className={styles.input}
                    value={schemeDraft.code}
                    disabled={schemeWizard.mode === 'edit'}
                    placeholder="e.g. cbcs-2024"
                    onChange={(e) => setSchemeDraft((s) => ({ ...s, code: e.target.value.toLowerCase() }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="sch-name">Scheme Name *</label>
                  <input
                    id="sch-name"
                    className={styles.input}
                    value={schemeDraft.name}
                    placeholder="e.g. NEP / CBCS Scheme 2024"
                    onChange={(e) => setSchemeDraft((s) => ({ ...s, name: e.target.value }))}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="sch-prog">Academic Program *</label>
                  <select
                    id="sch-prog"
                    className={styles.selectInput}
                    value={schemeDraft.academic_program_id}
                    disabled={schemeWizard.mode === 'edit'}
                    onChange={(e) =>
                      setSchemeDraft((s) => ({ ...s, academic_program_id: e.target.value }))
                    }
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="sch-auth">Authority Institution *</label>
                  <select
                    id="sch-auth"
                    className={styles.selectInput}
                    value={schemeDraft.authority_institution_id}
                    onChange={(e) =>
                      setSchemeDraft((s) => ({ ...s, authority_institution_id: e.target.value }))
                    }
                  >
                    {institutions.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.code} — {i.institution_type})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="sch-start">Effective Batch Start *</label>
                  <input
                    id="sch-start"
                    type="number"
                    className={styles.input}
                    value={schemeDraft.effective_batch_start}
                    onChange={(e) =>
                      setSchemeDraft((s) => ({ ...s, effective_batch_start: e.target.value }))
                    }
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="sch-end">Effective Batch End (blank = ongoing)</label>
                  <input
                    id="sch-end"
                    type="number"
                    className={styles.input}
                    value={schemeDraft.effective_batch_end}
                    onChange={(e) =>
                      setSchemeDraft((s) => ({ ...s, effective_batch_end: e.target.value }))
                    }
                  />
                </div>
              </div>
              <SchemeEvidence draft={schemeDraft} setDraft={setSchemeDraft} />
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={schemeDraft.is_active}
                  onChange={(e) => setSchemeDraft((s) => ({ ...s, is_active: e.target.checked }))}
                />
                <span>Scheme active for college adoption</span>
              </label>
              <div className={styles.wizardFooter}>
                <span className={styles.metaSubtext}>Step 1</span>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={() => {
                    const msg = validateSchemeStep1();
                    if (msg) {
                      setErrorMsg(msg);
                      return;
                    }
                    clearAlerts();
                    setSchemeStep(2);
                  }}
                >
                  Continue →
                </button>
              </div>
            </div>
          ) : null}

          {schemeStep === 2 && schemeWizard.mode === 'create' ? (
            <div className={styles.form}>
              <PeriodType value={schemeDraft.period_kind} onChange={period_kind =>
                setSchemeDraft(old => ({ ...old, period_kind, initial_semesters_count: period_kind === 'annual_part' ? '3' : period_kind === 'coursework' ? '1' : '6' }))
              } />
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="sch-sem-count">
                  Pre-create academic periods (0–12)
                </label>
                <input
                  id="sch-sem-count"
                  type="number"
                  min={0}
                  max={12}
                  className={styles.input}
                  value={schemeDraft.initial_semesters_count}
                  onChange={(e) =>
                    setSchemeDraft((s) => ({ ...s, initial_semesters_count: e.target.value }))
                  }
                />
                <span className={styles.metaSubtext}>
                  You can also add periods and subjects later.
                </span>
              </div>
              <div className={styles.wizardFooter}>
                <button type="button" className={styles.secondaryBtn} onClick={() => setSchemeStep(1)}>
                  ← Back
                </button>
                <button type="button" className={styles.primaryBtn} onClick={() => setSchemeStep(3)}>
                  Review Scheme →
                </button>
              </div>
            </div>
          ) : null}

          {(schemeStep === 3 && schemeWizard.mode === 'create') ||
          (schemeStep === 2 && schemeWizard.mode === 'edit') ? (
            <div className={styles.form}>
              {schemeWizard.mode === 'edit' ? (
                <>
                  <DiffReviewList rows={schemeDiffRows} />
                  {schemeDeactivationImpact ? (
                    <div className={styles.warningBanner}>
                      <div className={styles.warningBannerTitle}>High-Impact Scheme Edit Warning</div>
                      <p className={styles.warningBannerText}>
                        Adopted colleges ({dependencies.adoptionsByScheme?.[schemeWizard.scheme.id] || 0}),
                        published papers ({dependencies.publishedByScheme?.[schemeWizard.scheme.id] || 0}),
                        or comparison groups ({dependencies.groupsByScheme?.[schemeWizard.scheme.id] || 0}) reference this scheme.
                      </p>
                      <label className={styles.checkboxRow}>
                        <input
                          type="checkbox"
                          checked={schemeConfirmRisk}
                          onChange={(e) => setSchemeConfirmRisk(e.target.checked)}
                        />
                        <span>Confirm risky structural change to adopted/published scheme.</span>
                      </label>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className={styles.profileGrid}>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Code &amp; Batch</span>
                    <span className={styles.profileValue}>
                      {schemeDraft.code} ({formatBatchWindow(schemeDraft.effective_batch_start, schemeDraft.effective_batch_end)})
                    </span>
                  </div>
                  <div className={styles.profileItem}>
                    <span className={styles.profileLabel}>Initial Semesters</span>
                    <span className={styles.profileValue}>{schemeDraft.initial_semesters_count} period(s) · {periodLabel(schemeDraft.period_kind, 1)}</span>
                  </div>
                </div>
              )}
              <div className={styles.wizardFooter}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setSchemeStep(schemeWizard.mode === 'create' ? 2 : 1)}
                  disabled={busy}
                >
                  ← Back
                </button>
                <button type="button" className={styles.primaryBtn} onClick={submitScheme} disabled={busy}>
                  {busy ? 'Saving...' : schemeWizard.mode === 'create' ? 'Create Scheme' : 'Confirm & Save Scheme'}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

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

      <section className={styles.panelCard} aria-label="Academic programs list">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Academic Programs</h2>
            <p className={styles.panelCardSubtitle}>
              Global degree &amp; diploma definitions ({programs.length} total).
            </p>
          </div>
          <div className={styles.actionRow}>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              <span>Show inactive</span>
            </label>
            {canWriteGlobal ? (
              <button type="button" className={styles.smallBtnPrimary} onClick={openCreateProgram}>
                + Add Program
              </button>
            ) : null}
          </div>
        </div>

        {programs.filter((p) => showInactive || p.is_active).length === 0 ? (
          <div className={styles.emptyState}>No academic programs created yet.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Program</th>
                  <th>Award / Level</th>
                  <th>Dependencies</th>
                  <th>Status</th>
                  {canWriteGlobal ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {programs
                  .filter((p) => showInactive || p.is_active)
                  .map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      <div className={styles.metaSubtext}><code>{p.code}</code></div>
                    </td>
                    <td>
                      <span>{p.award_name || '—'}</span>
                      <div className={styles.metaSubtext}>{p.degree_level || '—'}</div>
                    </td>
                    <td>
                      <div className={styles.depList}>
                        <span className={styles.depChip}>Schemes: {dependencies.schemesByProgram?.[p.id] || 0}</span>
                        <span className={styles.depChip}>Offerings: {dependencies.offeringsByProgram?.[p.id] || 0}</span>
                        <span className={styles.depChip}>Published: {dependencies.publishedByProgram?.[p.id] || 0}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`${styles.statusBadge} ${p.is_active ? styles.statusActive : styles.statusRevoked}`}>
                        {p.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canWriteGlobal ? (
                      <td>
                        <div className={styles.actionRow}>
                          <button type="button" className={styles.smallBtnPrimary} onClick={() => openEditProgram(p)}>
                            Edit
                          </button>
                          {!p.is_active ? (
                            <button
                              type="button"
                              className={styles.smallBtn}
                              disabled={busy}
                              onClick={() => reactivateItem('/api/admin/programs', p.id, p.name)}
                            >
                              Reactivate
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                            onClick={() =>
                              setDeleteTarget({
                                endpoint: '/api/admin/programs',
                                id: p.id,
                                entityLabel: 'Academic Program',
                                expectedName: p.name,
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

      <section className={styles.panelCard} aria-label="Academic schemes catalogue">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Academic Schemes &amp; Authority Ownership</h2>
            <p className={styles.panelCardSubtitle}>
              Curriculum versions authored by universities or autonomous authorities ({schemes.length} total).
            </p>
          </div>
          {canWriteGlobal ? (
            <button
              type="button"
              className={styles.smallBtnPrimary}
              onClick={openCreateScheme}
              disabled={programs.length === 0 || institutions.length === 0}
            >
              + Add Scheme
            </button>
          ) : null}
        </div>

        {schemes.length === 0 ? (
          <div className={styles.emptyState}>
            No academic schemes created yet. Create a program first, then define an academic scheme.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Scheme</th>
                  <th>Program &amp; Authored By</th>
                  <th>Batch Window</th>
                  <th>Dependencies</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {schemes
                  .filter((s) => showInactive || s.is_active)
                  .map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name}</strong>
                      <div className={styles.metaSubtext}><code>{s.code}</code></div>
                    </td>
                    <td>
                      <strong>{s.program?.name || '—'}</strong>
                      <div className={styles.metaSubtext}>
                        Authored by {s.authority?.name || 'Unknown'} (<code>{s.authority?.code || '—'}</code>)
                      </div>
                    </td>
                    <td>{formatBatchWindow(s.effective_batch_start, s.effective_batch_end)}</td>
                    <td>
                      <div className={styles.depList}>
                        <span className={styles.depChip}>Sems: {dependencies.semestersByScheme?.[s.id] || 0}</span>
                        <span className={styles.depChip}>Subjects: {dependencies.subjectsByScheme?.[s.id] || 0}</span>
                        <span className={styles.depChip}>Adoptions: {dependencies.adoptionsByScheme?.[s.id] || 0}</span>
                        <span className={styles.depChip}>Published: {dependencies.publishedByScheme?.[s.id] || 0}</span>
                      </div>
                    </td>
                    <td>
                      <span className={`${styles.statusBadge} ${s.is_active ? styles.statusActive : styles.statusRevoked}`}>
                        {s.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className={styles.actionRow}>
                        <button
                          type="button"
                          className={selectedScheme?.id === s.id ? styles.smallBtnPrimary : styles.smallBtn}
                          onClick={() => setSelectedSchemeId(s.id)}
                        >
                          {selectedScheme?.id === s.id ? 'Inspecting' : 'Semesters & Subjects'}
                        </button>
                        {canWriteGlobal ? (
                          <>
                            <button type="button" className={styles.smallBtn} onClick={() => openEditScheme(s)}>
                              Edit Scheme
                            </button>
                            {!s.is_active ? (
                              <button
                                type="button"
                                className={styles.smallBtn}
                                disabled={busy}
                                onClick={() => reactivateItem('/api/admin/schemes', s.id, s.name)}
                              >
                                Reactivate
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                              onClick={() =>
                                setDeleteTarget({
                                  endpoint: '/api/admin/schemes',
                                  id: s.id,
                                  entityLabel: 'Academic Scheme',
                                  expectedName: s.name,
                                })
                              }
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

      {selectedScheme ? (
        <section className={styles.panelCard} aria-label="Selected scheme syllabus builder">
          <div className={styles.panelCardHeader}>
            <div>
              <h2 className={styles.panelCardTitle}>
                Curriculum Outline: {selectedScheme.name}
              </h2>
              <p className={styles.panelCardSubtitle}>
                Authored by {selectedScheme.authority?.name || '—'} · Program{' '}
                {selectedScheme.program?.name || '—'} · Batch{' '}
                {formatBatchWindow(selectedScheme.effective_batch_start, selectedScheme.effective_batch_end)}
              </p>
            </div>
            {canWriteGlobal ? (
              <button
                type="button"
                className={styles.smallBtnPrimary}
                onClick={() => openCreateSubject(selectedTree[selectedTree.length - 1]?.semester_number || 1)}
              >
                + Add Scheme Subject
              </button>
            ) : null}
          </div>

          {canWriteGlobal && subjWizard ? (
            <div className={styles.wizardCard} style={{ marginBottom: '1rem' }}>
              <div className={styles.panelCardHeader}>
                <h3 className={styles.panelCardTitle}>
                  {subjWizard.mode === 'create'
                    ? 'Add Core Subject to Scheme'
                    : `Edit Subject: ${subjWizard.subject.subject_code}`}
                </h3>
                <button type="button" className={styles.smallBtn} onClick={() => setSubjWizard(null)}>
                  Cancel
                </button>
              </div>
              <WizardStepper
                steps={['1. Subject Details', subjWizard.mode === 'create' ? '2. Confirm Add' : '2. Diff & Impact']}
                activeStep={subjStep}
              />
              {subjStep === 1 ? (
                <div className={styles.form}>
                  <div className={styles.formGrid}>
                    {subjWizard.mode === 'create' ? (
                      <div className={styles.fieldGroup}>
                        <label className={styles.label} htmlFor="sub-sem-num">Academic period number *</label>
                        <input
                          id="sub-sem-num"
                          type="number"
                          min={1}
                          className={styles.input}
                          value={subjDraft.semester_number}
                          onChange={(e) => setSubjDraft((s) => ({ ...s, semester_number: e.target.value }))}
                        />
                      </div>
                    ) : null}
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="sub-code">Subject Code *</label>
                      <input
                        id="sub-code"
                        className={styles.input}
                        value={subjDraft.subject_code}
                        placeholder="e.g. CS101"
                        onChange={(e) => setSubjDraft((s) => ({ ...s, subject_code: e.target.value }))}
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="sub-name">Subject Name *</label>
                      <input
                        id="sub-name"
                        className={styles.input}
                        value={subjDraft.subject_name}
                        placeholder="e.g. Programming in C"
                        onChange={(e) => setSubjDraft((s) => ({ ...s, subject_name: e.target.value }))}
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="sub-type">Subject Type</label>
                      <select
                        id="sub-type"
                        className={styles.selectInput}
                        value={subjDraft.subject_type}
                        onChange={(e) => setSubjDraft((s) => ({ ...s, subject_type: e.target.value }))}
                      >
                        <option value="theory">Theory</option>
                        <option value="practical">Practical / Lab</option>
                        <option value="core">Core</option>
                        <option value="elective">Elective</option>
                      </select>
                    </div>
                    <label className={styles.fieldGroup}>
                      Course category
                      <select className={styles.selectInput} value={subjDraft.course_category || ''}
                        onChange={e => setSubjDraft(old => ({ ...old, course_category: e.target.value }))}>
                        <option value="">Unspecified</option>
                        {COURSE_CATEGORIES.map(code => <option key={code} value={code}>{code}</option>)}
                      </select>
                    </label>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="sub-credits">Credits</label>
                      <input
                        id="sub-credits"
                        type="number"
                        step="0.5"
                        min={0}
                        className={styles.input}
                        value={subjDraft.credits}
                        onChange={(e) => setSubjDraft((s) => ({ ...s, credits: e.target.value }))}
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="sub-units">Syllabus Units</label>
                      <input
                        id="sub-units"
                        type="number"
                        min={0}
                        className={styles.input}
                        value={subjDraft.syllabus_unit_count}
                        onChange={(e) =>
                          setSubjDraft((s) => ({ ...s, syllabus_unit_count: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <label className={styles.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={subjDraft.is_active}
                      onChange={(e) => setSubjDraft((s) => ({ ...s, is_active: e.target.checked }))}
                    />
                    <span>Subject active</span>
                  </label>
                  <div className={styles.wizardFooter}>
                    <span className={styles.metaSubtext}>Step 1 of 2</span>
                    <button type="button" className={styles.primaryBtn} onClick={() => setSubjStep(2)}>
                      Continue →
                    </button>
                  </div>
                </div>
              ) : (
                <div className={styles.form}>
                  {subjWizard.mode === 'edit' ? (
                    <>
                      <DiffReviewList rows={subjectDiffRows} />
                      {!subjDraft.is_active &&
                      subjWizard.subject.is_active &&
                      ((dependencies.publishedBySchemeSubject?.[subjWizard.subject.id] || 0) +
                        (dependencies.groupsBySchemeSubject?.[subjWizard.subject.id] || 0) >
                        0) ? (
                        <div className={styles.warningBanner}>
                          <div className={styles.warningBannerTitle}>Published Paper Warning</div>
                          <label className={styles.checkboxRow}>
                            <input
                              type="checkbox"
                              checked={subjConfirmRisk}
                              onChange={(e) => setSubjConfirmRisk(e.target.checked)}
                            />
                            <span>Confirm deactivating subject linked to published papers/groups.</span>
                          </label>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className={styles.infoBanner}>
                      <div className={styles.infoBannerTitle}>Ready to Add Core Subject</div>
                      <p className={styles.infoBannerText}>
                        {periodLabel(selectedTree[0]?.period_kind, subjDraft.semester_number)} · {subjDraft.subject_code} — {subjDraft.subject_name}
                      </p>
                    </div>
                  )}
                  <div className={styles.wizardFooter}>
                    <button type="button" className={styles.secondaryBtn} onClick={() => setSubjStep(1)} disabled={busy}>
                      ← Back
                    </button>
                    <button type="button" className={styles.primaryBtn} onClick={submitSubject} disabled={busy}>
                      {busy ? 'Saving...' : subjWizard.mode === 'create' ? 'Add Subject' : 'Confirm & Save'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {canWriteGlobal ? (
            <form onSubmit={handleAddSemester} className={styles.filterToolbar}>
              <div className={styles.filterGroup}>
                <PeriodType value={newPeriodKind} onChange={setNewPeriodKind} />
                <input
                  type="number"
                  min={1}
                  max={30}
                  aria-label="New academic period number"
                  className={styles.compactInput}
                  style={{ width: '90px' }}
                  value={newSemNumber}
                  onChange={(e) => setNewSemNumber(e.target.value)}
                />
                <input
                  type="text"
                  aria-label="New academic period label"
                  className={styles.compactInput}
                  placeholder={periodLabel(newPeriodKind, Number(newSemNumber) || 1)}
                  value={newSemName}
                  onChange={(e) => setNewSemName(e.target.value)}
                />
                <button type="submit" className={styles.smallBtn} disabled={busy}>
                  + Add Period
                </button>
              </div>
            </form>
          ) : null}

          {selectedTree.length === 0 ? (
            <div className={styles.emptyState}>
              No semesters defined in this scheme yet. Add a semester or subject to build out the syllabus.
            </div>
          ) : (
            <div className={styles.treeList}>
              {selectedTree.map((sem) => (
                <div key={sem.id} className={styles.semesterCard}>
                  <div className={styles.semesterCardHeader}>
                    <div>
                      {editingSemId === sem.id && canWriteGlobal ? (
                        <div className={styles.actionRow}>
                          <input
                            className={styles.compactInput}
                            value={editingSemName}
                            onChange={(e) => setEditingSemName(e.target.value)}
                          />
                          <button
                            type="button"
                            className={styles.smallBtnPrimary}
                            onClick={() => handleSaveSemesterName(sem.id)}
                            disabled={busy}
                          >
                            Save Name
                          </button>
                          <button
                            type="button"
                            className={styles.smallBtn}
                            onClick={() => setEditingSemId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <strong>{sem.name}</strong>{' '}
                          <span className={styles.metaSubtext}>
                            (#{sem.semester_number} · {sem.subjects.length} subject(s))
                          </span>
                        </>
                      )}
                    </div>
                    {canWriteGlobal ? (
                      <div className={styles.actionRow}>
                        <button
                          type="button"
                          className={styles.smallBtn}
                          onClick={() => {
                            setEditingSemId(sem.id);
                            setEditingSemName(sem.name);
                          }}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className={styles.smallBtnPrimary}
                          onClick={() => openCreateSubject(sem.semester_number)}
                        >
                          + Subject
                        </button>
                        <button
                          type="button"
                          className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                          onClick={() =>
                            setDeleteTarget({
                              endpoint: '/api/admin/semesters',
                              id: sem.id,
                              entityLabel: 'Semester',
                              expectedName: sem.name,
                            })
                          }
                        >
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {sem.subjects.length === 0 ? (
                    <span className={styles.metaSubtext}>No core subjects listed for this semester yet.</span>
                  ) : (
                    <div className={styles.subjectList}>
                      {sem.subjects
                        .filter((sub) => showInactive || sub.is_active)
                        .map((sub) => (
                        <div key={sub.id} className={styles.subjectRow}>
                          <div>
                            <strong>{sub.subject_code}</strong> — {sub.subject_name}
                            <div className={styles.metaSubtext}>
                              {sub.course_category && `${sub.course_category} · `}{sub.subject_type || 'theory'} · {sub.credits ?? '—'} credits
                              {sub.syllabus_unit_count !== null ? ` · ${sub.syllabus_unit_count} units` : ''}
                              {' · '}Papers:{' '}
                              {dependencies.publishedBySchemeSubject?.[sub.id] || 0}
                            </div>
                          </div>
                          <div className={styles.actionRow}>
                            <span
                              className={`${styles.statusBadge} ${
                                sub.is_active ? styles.statusActive : styles.statusRevoked
                              }`}
                            >
                              {sub.is_active ? 'Active' : 'Inactive'}
                            </span>
                            {canWriteGlobal ? (
                              <>
                                <button
                                  type="button"
                                  className={styles.smallBtn}
                                  onClick={() => openEditSubject(sub)}
                                >
                                  Edit
                                </button>
                                {!sub.is_active ? (
                                  <button
                                    type="button"
                                    className={styles.smallBtn}
                                    disabled={busy}
                                    onClick={() =>
                                      reactivateItem('/api/admin/subjects', sub.id, sub.subject_name)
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
                                      endpoint: '/api/admin/subjects',
                                      id: sub.id,
                                      entityLabel: 'Scheme Subject',
                                      expectedName: sub.subject_name,
                                    })
                                  }
                                >
                                  Delete
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
