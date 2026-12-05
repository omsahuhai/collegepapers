'use client';

import React, { useMemo, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import {
  extractYearFromFilename,
  formatSessionWithYear,
  MAX_PDF_SIZE_BYTES,
  normalizePathSlug,
  validateSessionIncludesYear,
} from '../../../../lib/admin/paper-guards.js';
import {
  getAvailableAssessmentTypesForInstitution,
  getAvailableProgramsForInstitution,
  getAvailableSchemesForSelection,
  getAvailableSemestersForScheme,
  getAvailableSubjectsForSelection,
  uploadSinglePaperPipeline,
} from './paperUploadClient.js';

const STEPS = [
  { id: 1, title: 'Shared Metadata' },
  { id: 2, title: 'Select PDFs & Per-File Year/Session' },
  { id: 3, title: 'Upload Progress & Summary' },
];

export default function BulkPaperUploadWizard({
  role,
  scopedInstitutionId,
  institutions = [],
  programs = [],
  schemes = [],
  semesters = [],
  schemeSubjects = [],
  offerings = [],
  adoptions = [],
  localSubjects = [],
  assessmentTypes = [],
  examinationCategories = [],
  onPaperCreated,
  onSwitchToManage,
}) {
  const defaultInstId =
    role === 'super_admin'
      ? institutions[0]?.id || ''
      : scopedInstitutionId || institutions[0]?.id || '';

  const defaultSemCat =
    examinationCategories.find((c) => c.category_code === 'semester_exam')?.id ||
    examinationCategories[0]?.id ||
    '';

  const [step, setStep] = useState(1);
  const [institutionId, setInstitutionId] = useState(defaultInstId);
  const [programId, setProgramId] = useState('');
  const [schemeId, setSchemeId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [subjectValue, setSubjectValue] = useState('');

  const [categoryId, setCategoryId] = useState(defaultSemCat);
  const [defaultAssessmentTypeId, setDefaultAssessmentTypeId] = useState('');
  const [defaultSessionPattern, setDefaultSessionPattern] = useState('Winter');
  const [studentCategories, setStudentCategories] = useState(['regular']);
  const [publishNow, setPublishNow] = useState(true);

  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [hasCompletedBatch, setHasCompletedBatch] = useState(false);

  const availablePrograms = useMemo(
    () =>
      getAvailableProgramsForInstitution({
        institutionId,
        programs,
        offerings,
        schemes,
      }),
    [institutionId, programs, offerings, schemes]
  );

  const availableSchemes = useMemo(
    () =>
      getAvailableSchemesForSelection({
        institutionId,
        programId,
        schemes,
        offerings,
        adoptions,
      }),
    [institutionId, programId, schemes, offerings, adoptions]
  );

  const availableSemesters = useMemo(
    () => getAvailableSemestersForScheme({ schemeId, semesters }),
    [schemeId, semesters]
  );

  const availableSubjects = useMemo(
    () =>
      getAvailableSubjectsForSelection({
        institutionId,
        programId,
        schemeId,
        semesterId,
        schemeSubjects,
        localSubjects,
        offerings,
        adoptions,
      }),
    [
      institutionId,
      programId,
      schemeId,
      semesterId,
      schemeSubjects,
      localSubjects,
      offerings,
      adoptions,
    ]
  );

  const selectedSubject = useMemo(
    () => availableSubjects.find((s) => s.value === subjectValue) || null,
    [availableSubjects, subjectValue]
  );

  const selectedCategory = useMemo(
    () => examinationCategories.find((c) => c.id === categoryId) || null,
    [examinationCategories, categoryId]
  );
  const isInternalExam = selectedCategory?.category_code === 'internal_exams';

  const availableAssessmentTypes = useMemo(
    () => getAvailableAssessmentTypesForInstitution({ institutionId, assessmentTypes }),
    [institutionId, assessmentTypes]
  );

  // Detect duplicate session+assessment keys within the queued batch
  const duplicateKeySet = useMemo(() => {
    const counts = new Map();
    for (const item of items) {
      const key = `${normalizePathSlug(item.examinationSession)}::${
        isInternalExam ? item.assessmentTypeId || '' : ''
      }`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set();
    for (const [k, count] of counts.entries()) {
      if (count > 1) dups.add(k);
    }
    return dups;
  }, [items, isInternalExam]);

  function getItemKey(item) {
    return `${normalizePathSlug(item.examinationSession)}::${
      isInternalExam ? item.assessmentTypeId || '' : ''
    }`;
  }

  function handleInstitutionChange(nextInstId) {
    setInstitutionId(nextInstId);
    setProgramId('');
    setSchemeId('');
    setSemesterId('');
    setSubjectValue('');
    setDefaultAssessmentTypeId('');
    setError('');
  }

  function handleCategoryChange(nextCatId) {
    setCategoryId(nextCatId);
    const cat = examinationCategories.find((c) => c.id === nextCatId);
    if (cat?.category_code === 'internal_exams') {
      setStudentCategories(['regular']);
      if (!defaultAssessmentTypeId && availableAssessmentTypes[0]) {
        setDefaultAssessmentTypeId(availableAssessmentTypes[0].id);
      }
    } else {
      setDefaultAssessmentTypeId('');
    }
    setError('');
  }

  function toggleStudentCategory(catCode) {
    if (isInternalExam && catCode === 'private') return;
    setStudentCategories((prev) => {
      if (prev.includes(catCode)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== catCode);
      }
      return [...prev, catCode];
    });
  }

  function validateSharedStep1() {
    if (!institutionId) return 'Select a conducting institution.';
    if (!programId) return 'Select an academic program.';
    if (!schemeId) return 'Select an academic scheme.';
    if (!semesterId) return 'Select a semester.';
    if (!selectedSubject) return 'Select a subject.';
    if (!categoryId) return 'Select an examination category.';
    if (isInternalExam && !defaultAssessmentTypeId) {
      return 'Select a default assessment type for internal exams.';
    }
    if (!studentCategories.length) return 'Select at least one student eligibility category.';
    return '';
  }

  function handleContinueToFiles() {
    const err = validateSharedStep1();
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setStep(2);
  }

  function handleAddFiles(fileList) {
    setError('');
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const currentYear = new Date().getFullYear();
    const newItems = files.map((file, idx) => {
      const detectedYear = extractYearFromFilename(file.name);
      const yearStr = detectedYear ? String(detectedYear) : '';
      const sessionStr = detectedYear
        ? formatSessionWithYear(defaultSessionPattern, detectedYear)
        : '';

      return {
        id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        examinationYear: yearStr || String(currentYear - items.length - idx),
        examinationSession:
          sessionStr ||
          formatSessionWithYear(defaultSessionPattern, currentYear - items.length - idx),
        autoDetectedYear: Boolean(detectedYear),
        assessmentTypeId: isInternalExam ? defaultAssessmentTypeId : '',
        title: '',
        status: 'queued', // queued | creating_intent | uploading | finalizing | publishing | published | draft | failed
        progress: 0,
        error: '',
        paperId: null,
        aiJob: null,
      };
    });

    setItems((prev) => [...prev, ...newItems]);
  }

  function updateItem(id, patch) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (patch.file) {
          next.status = 'queued';
          next.error = '';
          next.progress = 0;
        }
        return next;
      })
    );
  }

  function removeItem(id) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  async function runBatch(onlyFailed = false) {
    const err1 = validateSharedStep1();
    if (err1) {
      setError(err1);
      return;
    }
    if (items.length === 0) {
      setError('Add at least one PDF file before starting the batch upload.');
      return;
    }

    setError('');
    setStep(3);
    setIsRunning(true);
    setHasCompletedBatch(false);

    const targets = items.filter((it) =>
      onlyFailed ? it.status === 'failed' : it.status === 'queued' || it.status === 'failed'
    );

    for (const target of targets) {
      updateItem(target.id, { status: 'creating_intent', error: '', progress: 0 });
      try {
        // Per-file client check (extension / size / session-year) — failed rows fail individually without aborting others
        if (target.file.size > MAX_PDF_SIZE_BYTES) {
          throw new Error(
            `File exceeds 50 MiB limit (${(target.file.size / (1024 * 1024)).toFixed(1)} MiB).`
          );
        }
        const sessionCheck = validateSessionIncludesYear(
          target.examinationSession,
          target.examinationYear
        );
        if (!sessionCheck.valid) {
          throw new Error(sessionCheck.error);
        }

        const outcome = await uploadSinglePaperPipeline({
          file: target.file,
          conductingInstitutionId: institutionId,
          examinationCategoryId: categoryId,
          assessmentTypeId: isInternalExam ? target.assessmentTypeId : null,
          academicProgramId: programId,
          academicSchemeId: schemeId,
          semesterId,
          schemeSubjectId: selectedSubject.kind === 'scheme' ? selectedSubject.id : null,
          offeringLocalSubjectId: selectedSubject.kind === 'local' ? selectedSubject.id : null,
          examinationYear: Number(target.examinationYear),
          examinationSession: target.examinationSession.trim(),
          studentCategories,
          title: target.title,
          publishNow,
          onStageChange: (nextStage) => {
            if (nextStage === 'done') {
              updateItem(target.id, {
                status: publishNow ? 'published' : 'draft',
                progress: 100,
              });
            } else {
              updateItem(target.id, { status: nextStage });
            }
          },
          onUploadProgress: (pct) => {
            updateItem(target.id, { progress: pct });
          },
        });

        updateItem(target.id, {
          status: publishNow ? 'published' : 'draft',
          progress: 100,
          error: '',
          paperId: outcome.paper?.id || null,
          aiJob: outcome.aiJob || null,
        });
        onPaperCreated?.(outcome.paper);
      } catch (err) {
        updateItem(target.id, {
          status: 'failed',
          error: err?.message || 'Upload failed.',
        });
      }
    }

    setIsRunning(false);
    setHasCompletedBatch(true);
  }

  const summary = useMemo(() => {
    const succeeded = items.filter((i) => i.status === 'published' || i.status === 'draft').length;
    const failed = items.filter((i) => i.status === 'failed').length;
    const pending = items.length - succeeded - failed;
    return { total: items.length, succeeded, failed, pending };
  }, [items]);

  const selectedInst = institutions.find((i) => i.id === institutionId);

  return (
    <section className={styles.wizardCard} aria-label="Bulk paper upload wizard">
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>Bulk Paper Upload (Multiple PDFs)</h2>
          <p className={styles.panelCardSubtitle}>
            Select shared subject metadata once, assign per-file examination year &amp; session (auto-detected from filenames when present), and upload all files through the exact same validated pipeline without all-or-nothing failure.
          </p>
        </div>
      </div>

      <div className={styles.wizardStepper} role="list" aria-label="Bulk upload steps">
        {STEPS.map((s) => {
          const isActive = step === s.id;
          const isDone = step > s.id || (s.id === 3 && hasCompletedBatch);
          return (
            <div
              key={s.id}
              role="listitem"
              className={`${styles.wizardStepItem} ${isActive ? styles.wizardStepActive : ''} ${
                isDone ? styles.wizardStepDone : ''
              }`}
            >
              <span className={styles.wizardStepNumber}>{isDone ? '✓' : s.id}</span>
              <span>{s.title}</span>
            </div>
          );
        })}
      </div>

      {error ? (
        <div className={styles.alertError} role="alert">
          <span>{error}</span>
        </div>
      ) : null}

      {step === 1 ? (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-inst">
                Conducting Institution
              </label>
              {role === 'super_admin' ? (
                <select
                  id="bulk-inst"
                  className={styles.selectInput}
                  value={institutionId}
                  onChange={(e) => handleInstitutionChange(e.target.value)}
                >
                  <option value="">Select institution...</option>
                  {institutions.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.code})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="bulk-inst"
                  type="text"
                  className={styles.input}
                  value={selectedInst ? `${selectedInst.name} (${selectedInst.code})` : institutionId}
                  disabled
                />
              )}
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-program">
                Academic Program
              </label>
              <select
                id="bulk-program"
                className={styles.selectInput}
                value={programId}
                onChange={(e) => {
                  setProgramId(e.target.value);
                  setSchemeId('');
                  setSemesterId('');
                  setSubjectValue('');
                }}
              >
                <option value="">Select program...</option>
                {availablePrograms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-scheme">
                Academic Scheme
              </label>
              <select
                id="bulk-scheme"
                className={styles.selectInput}
                value={schemeId}
                onChange={(e) => {
                  setSchemeId(e.target.value);
                  setSemesterId('');
                  setSubjectValue('');
                }}
                disabled={!programId}
              >
                <option value="">Select scheme...</option>
                {availableSchemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-semester">
                Semester
              </label>
              <select
                id="bulk-semester"
                className={styles.selectInput}
                value={semesterId}
                onChange={(e) => {
                  setSemesterId(e.target.value);
                  setSubjectValue('');
                }}
                disabled={!schemeId}
              >
                <option value="">Select semester...</option>
                {availableSemesters.map((sem) => (
                  <option key={sem.id} value={sem.id}>
                    {sem.name} (Sem {sem.semester_number})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-subject">
                Subject (Scheme or Local Elective)
              </label>
              <select
                id="bulk-subject"
                className={styles.selectInput}
                value={subjectValue}
                onChange={(e) => setSubjectValue(e.target.value)}
                disabled={!semesterId}
              >
                <option value="">Select subject...</option>
                {availableSubjects.map((subj) => (
                  <option key={subj.value} value={subj.value}>
                    {subj.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-category">
                Examination Category
              </label>
              <select
                id="bulk-category"
                className={styles.selectInput}
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
              >
                {examinationCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.display_name}
                  </option>
                ))}
              </select>
            </div>

            {isInternalExam ? (
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="bulk-assess">
                  Default Assessment Type
                </label>
                <select
                  id="bulk-assess"
                  className={styles.selectInput}
                  value={defaultAssessmentTypeId}
                  onChange={(e) => setDefaultAssessmentTypeId(e.target.value)}
                >
                  <option value="">Select assessment type...</option>
                  {availableAssessmentTypes.map((at) => (
                    <option key={at.id} value={at.id}>
                      {at.name} ({at.code})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="bulk-pattern">
                Default Session Prefix
              </label>
              <select
                id="bulk-pattern"
                className={styles.selectInput}
                value={defaultSessionPattern}
                onChange={(e) => setDefaultSessionPattern(e.target.value)}
              >
                <option value="Winter">Winter (e.g. Winter 2025)</option>
                <option value="May-June">May-June (e.g. May-June 2025)</option>
                <option value="Nov-Dec">Nov-Dec (e.g. Nov-Dec 2025)</option>
                <option value="Summer">Summer (e.g. Summer 2025)</option>
              </select>
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <span className={styles.label}>Shared Student Eligibility (D5)</span>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', paddingTop: '0.3rem' }}>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={studentCategories.includes('regular')}
                    onChange={() => toggleStudentCategory('regular')}
                  />
                  <span>Regular</span>
                </label>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={!isInternalExam && studentCategories.includes('private')}
                    disabled={isInternalExam}
                    onChange={() => toggleStudentCategory('private')}
                  />
                  <span>Private {isInternalExam ? '(Regular-only for Internals)' : ''}</span>
                </label>
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.label}>Post-Upload Action</span>
              <label className={styles.checkboxRow} style={{ paddingTop: '0.3rem' }}>
                <input
                  type="checkbox"
                  checked={publishNow}
                  onChange={(e) => setPublishNow(e.target.checked)}
                />
                <span>Publish each finalized paper immediately (auto-queues AI extraction)</span>
              </label>
            </div>
          </div>

          <div className={styles.wizardFooter}>
            <span className={styles.metaSubtext}>
              Per-file year &amp; session are configured next so multi-year PYQs never collide at the same canonical path.
            </span>
            <button type="button" className={styles.primaryBtn} onClick={handleContinueToFiles}>
              Select Multiple PDFs →
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className={styles.infoBanner}>
            <div className={styles.infoBannerTitle}>
              Per-File Year &amp; Session Required for Multi-Year Batches
            </div>
            <p className={styles.infoBannerText}>
              Because papers for the same subject usually arrive across multiple examination years (e.g. 2021–2025) and canonical Storage keys depend on the session string, each file keeps its own editable Year and Session (which must include that year).
            </p>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="bulk-pdf-input">
              Choose Multiple PDF Files
            </label>
            <input
              id="bulk-pdf-input"
              type="file"
              multiple
              accept=".pdf,application/pdf"
              className={styles.input}
              style={{ paddingTop: '0.55rem' }}
              onChange={(e) => {
                handleAddFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {items.length === 0 ? (
            <div className={styles.emptyState}>
              No PDFs queued yet. Select multiple PDFs above to configure each file’s year and session.
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.adminTable}>
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Exam Year</th>
                    <th>Session (must include year)</th>
                    {isInternalExam ? <th>Assessment Type</th> : null}
                    <th>Validation</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const sessionCheck = validateSessionIncludesYear(
                      item.examinationSession,
                      item.examinationYear
                    );
                    const isDupKey = duplicateKeySet.has(getItemKey(item));
                    const isPdfName = item.file.name.toLowerCase().endsWith('.pdf');
                    const isSizeOk = item.file.size > 0 && item.file.size <= MAX_PDF_SIZE_BYTES;
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.file.name}</strong>
                          <div className={styles.metaSubtext}>
                            {(item.file.size / 1024).toFixed(1)} KiB
                            {item.autoDetectedYear ? ' · year detected from filename' : ''}
                          </div>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1900}
                            max={2200}
                            className={styles.compactInput}
                            style={{ width: '92px' }}
                            value={item.examinationYear}
                            onChange={(e) => {
                              const nextY = e.target.value;
                              updateItem(item.id, {
                                examinationYear: nextY,
                                examinationSession: formatSessionWithYear(
                                  item.examinationSession || defaultSessionPattern,
                                  nextY
                                ),
                              });
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className={styles.compactInput}
                            style={{ minWidth: '170px' }}
                            value={item.examinationSession}
                            onChange={(e) =>
                              updateItem(item.id, { examinationSession: e.target.value })
                            }
                          />
                        </td>
                        {isInternalExam ? (
                          <td>
                            <select
                              className={styles.compactSelect}
                              value={item.assessmentTypeId}
                              onChange={(e) =>
                                updateItem(item.id, { assessmentTypeId: e.target.value })
                              }
                            >
                              {availableAssessmentTypes.map((at) => (
                                <option key={at.id} value={at.id}>
                                  {at.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        ) : null}
                        <td>
                          {!isPdfName || !isSizeOk ? (
                            <span className={`${styles.statusBadge} ${styles.statusRevoked}`}>
                              Invalid PDF/Size
                            </span>
                          ) : !sessionCheck.valid ? (
                            <span className={`${styles.statusBadge} ${styles.statusRevoked}`}>
                              Needs year in session
                            </span>
                          ) : isDupKey ? (
                            <span className={`${styles.statusBadge} ${styles.statusRevoked}`}>
                              Duplicate session in batch
                            </span>
                          ) : (
                            <span className={`${styles.statusBadge} ${styles.statusActive}`}>
                              Ready
                            </span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                            onClick={() => removeItem(item.id)}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className={styles.wizardFooter}>
            <button type="button" className={styles.secondaryBtn} onClick={() => setStep(1)}>
              ← Back to Metadata
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={items.length === 0}
              onClick={() => runBatch(false)}
            >
              Start Upload ({items.length} file{items.length === 1 ? '' : 's'})
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className={styles.statsRow}>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{summary.total}</div>
              <div className={styles.statCaption}>Total Files</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{summary.succeeded}</div>
              <div className={styles.statCaption}>Succeeded</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{summary.failed}</div>
              <div className={styles.statCaption}>Failed</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{summary.pending}</div>
              <div className={styles.statCaption}>In Progress / Queued</div>
            </div>
          </div>

          {hasCompletedBatch ? (
            <div
              className={summary.failed === 0 ? styles.alertSuccess : styles.warningBanner}
              role="status"
            >
              <div className={summary.failed === 0 ? undefined : styles.warningBannerTitle}>
                Batch complete: {summary.succeeded} succeeded, {summary.failed} failed.
              </div>
              {summary.failed > 0 ? (
                <p className={styles.warningBannerText}>
                  Each file processed independently—successful papers are already saved/published. You can fix the session/year or swap any failed file below and click Retry Failed Files.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Year / Session</th>
                  <th>Status</th>
                  <th>Details / Fix</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.file.name}</strong>
                      <div className={styles.metaSubtext}>
                        {(item.file.size / 1024).toFixed(1)} KiB
                      </div>
                    </td>
                    <td>
                      {item.status === 'failed' && !isRunning ? (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <input
                            type="number"
                            className={styles.compactInput}
                            style={{ width: '84px' }}
                            value={item.examinationYear}
                            onChange={(e) =>
                              updateItem(item.id, { examinationYear: e.target.value })
                            }
                          />
                          <input
                            type="text"
                            className={styles.compactInput}
                            style={{ width: '150px' }}
                            value={item.examinationSession}
                            onChange={(e) =>
                              updateItem(item.id, { examinationSession: e.target.value })
                            }
                          />
                        </div>
                      ) : (
                        <span>
                          {item.examinationSession} ({item.examinationYear})
                        </span>
                      )}
                    </td>
                    <td>
                      {item.status === 'published' ? (
                        <span className={`${styles.statusBadge} ${styles.statusActive}`}>
                          Published
                        </span>
                      ) : item.status === 'draft' ? (
                        <span className={`${styles.statusBadge} ${styles.roleBadgeSuper}`}>
                          Draft Saved
                        </span>
                      ) : item.status === 'failed' ? (
                        <span className={`${styles.statusBadge} ${styles.statusRevoked}`}>
                          Failed
                        </span>
                      ) : (
                        <span className={`${styles.statusBadge} ${styles.roleBadgeEditor}`}>
                          {item.status === 'uploading'
                            ? `Uploading (${item.progress}%)`
                            : item.status}
                        </span>
                      )}
                    </td>
                    <td>
                      {item.error ? (
                        <div style={{ display: 'grid', gap: '0.35rem' }}>
                          <span style={{ color: 'var(--accent-orange)', fontSize: '0.82rem' }}>
                            {item.error}
                          </span>
                          {!isRunning ? (
                            <input
                              type="file"
                              accept=".pdf,application/pdf"
                              aria-label={`Replace file for ${item.file.name}`}
                              onChange={(e) => {
                                const replacement = e.target.files?.[0];
                                if (replacement) {
                                  updateItem(item.id, { file: replacement });
                                }
                              }}
                            />
                          ) : null}
                        </div>
                      ) : item.paperId ? (
                        <span className={styles.metaSubtext}>
                          Paper <code>{item.paperId.slice(0, 8)}…</code>
                          {item.aiJob?.enqueued ? ' · AI extraction queued' : ''}
                        </span>
                      ) : (
                        <span className={styles.metaSubtext}>Waiting...</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.wizardFooter}>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={isRunning}
              onClick={() => setStep(2)}
            >
              ← Edit Queue
            </button>
            <div className={styles.actionRow}>
              {summary.failed > 0 ? (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={isRunning}
                  onClick={() => runBatch(true)}
                >
                  Retry Failed Files ({summary.failed})
                </button>
              ) : null}
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={isRunning}
                onClick={() => onSwitchToManage?.()}
              >
                View in Manage Papers →
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
