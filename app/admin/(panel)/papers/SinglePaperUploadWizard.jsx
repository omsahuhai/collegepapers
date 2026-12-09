'use client';

import React, { useMemo, useRef, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import {
  formatSessionWithYear,
  MAX_PDF_SIZE_BYTES,
  validateSessionIncludesYear,
} from '../../../../lib/admin/paper-guards.js';
import {
  computeStoragePathPreview,
  getAvailableAssessmentTypesForInstitution,
  getAvailableProgramsForInstitution,
  getAvailableSchemesForSelection,
  getAvailableSemestersForScheme,
  getAvailableSubjectsForSelection,
  uploadSinglePaperPipeline,
} from './paperUploadClient.js';

const STEPS = [
  { id: 1, title: 'Institution & Subject' },
  { id: 2, title: 'Exam, Session & Eligibility' },
  { id: 3, title: 'PDF Upload & Review' },
];

const SESSION_CHIPS = ['May-June', 'Nov-Dec', 'Winter', 'Summer'];

export default function SinglePaperUploadWizard({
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

  const defaultYear = String(new Date().getFullYear());
  const defaultSemCat =
    examinationCategories.find((c) => c.category_code === 'semester_exam')?.id ||
    examinationCategories[0]?.id ||
    '';

  const [step, setStep] = useState(1);
  const [institutionId, setInstitutionId] = useState(defaultInstId);
  const [programId, setProgramId] = useState('');
  const [schemeId, setSchemeId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [subjectValue, setSubjectValue] = useState(''); // 'scheme:<uuid>' | 'local:<uuid>'

  const [categoryId, setCategoryId] = useState(defaultSemCat);
  const [assessmentTypeId, setAssessmentTypeId] = useState('');
  const [examYear, setExamYear] = useState(defaultYear);
  const [examSession, setExamSession] = useState(`Winter ${defaultYear}`);
  const [studentCategories, setStudentCategories] = useState(['regular']);
  const [title, setTitle] = useState('');

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState('idle'); // idle | creating_intent | uploading | finalizing | publishing | done
  const [uploadProgress, setUploadProgress] = useState(0);
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);

  const selectedInstitution = useMemo(
    () => institutions.find((i) => i.id === institutionId) || null,
    [institutions, institutionId]
  );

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

  const selectedProgram = useMemo(
    () => availablePrograms.find((p) => p.id === programId) || null,
    [availablePrograms, programId]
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

  const selectedScheme = useMemo(
    () => availableSchemes.find((s) => s.id === schemeId) || null,
    [availableSchemes, schemeId]
  );

  const availableSemesters = useMemo(
    () => getAvailableSemestersForScheme({ schemeId, semesters }),
    [schemeId, semesters]
  );

  const selectedSemester = useMemo(
    () => availableSemesters.find((s) => s.id === semesterId) || null,
    [availableSemesters, semesterId]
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

  const selectedAssessmentType = useMemo(
    () => availableAssessmentTypes.find((at) => at.id === assessmentTypeId) || null,
    [availableAssessmentTypes, assessmentTypeId]
  );

  const sessionValidation = useMemo(
    () => validateSessionIncludesYear(examSession, examYear),
    [examSession, examYear]
  );

  const storagePathPreview = useMemo(
    () =>
      computeStoragePathPreview({
        conductingInstitution: selectedInstitution,
        program: selectedProgram,
        scheme: selectedScheme,
        semester: selectedSemester,
        subject: selectedSubject,
        categoryCode: selectedCategory?.category_code,
        session: examSession,
        assessmentType: selectedAssessmentType,
      }),
    [
      selectedInstitution,
      selectedProgram,
      selectedScheme,
      selectedSemester,
      selectedSubject,
      selectedCategory,
      examSession,
      selectedAssessmentType,
    ]
  );

  function handleInstitutionChange(nextInstId) {
    setInstitutionId(nextInstId);
    setProgramId('');
    setSchemeId('');
    setSemesterId('');
    setSubjectValue('');
    setAssessmentTypeId('');
    setError('');
  }

  function handleProgramChange(nextProgId) {
    setProgramId(nextProgId);
    setSchemeId('');
    setSemesterId('');
    setSubjectValue('');
    setError('');
  }

  function handleSchemeChange(nextSchemeId) {
    setSchemeId(nextSchemeId);
    setSemesterId('');
    setSubjectValue('');
    setError('');
  }

  function handleSemesterChange(nextSemesterId) {
    setSemesterId(nextSemesterId);
    setSubjectValue('');
    setError('');
  }

  function handleCategoryChange(nextCatId) {
    setCategoryId(nextCatId);
    setError('');
    const cat = examinationCategories.find((c) => c.id === nextCatId);
    if (cat?.category_code === 'internal_exams') {
      // D5: Internal exams are strictly regular-only
      setStudentCategories(['regular']);
      if (!assessmentTypeId && availableAssessmentTypes[0]) {
        setAssessmentTypeId(availableAssessmentTypes[0].id);
      }
    } else {
      setAssessmentTypeId('');
    }
  }

  function handleYearChange(nextYear) {
    setExamYear(nextYear);
    setError('');
  }

  function toggleStudentCategory(catCode) {
    if (isInternalExam && catCode === 'private') return;
    setStudentCategories((prev) => {
      if (prev.includes(catCode)) {
        if (prev.length === 1) return prev; // at least one required
        return prev.filter((c) => c !== catCode);
      }
      return [...prev, catCode];
    });
  }

  function validateStep1() {
    if (!institutionId) return 'Please select a conducting institution.';
    if (!programId) return 'Please select an academic program.';
    if (!schemeId) return 'Please select an academic scheme.';
    if (!semesterId) return 'Please select a semester.';
    if (!selectedSubject) return 'Please select a subject (scheme subject or local elective).';
    return '';
  }

  function validateStep2() {
    if (!categoryId) return 'Please select an examination category.';
    if (isInternalExam && !assessmentTypeId) {
      return 'Internal examination papers require selecting an assessment type configured for this institution.';
    }
    if (!sessionValidation.valid) {
      return sessionValidation.error;
    }
    if (!studentCategories || studentCategories.length === 0) {
      return 'Select at least one student eligibility category.';
    }
    if (isInternalExam && studentCategories.includes('private')) {
      return 'Internal exams are strictly Regular-only under Decision D5.';
    }
    return '';
  }

  function handleNextStep() {
    setError('');
    if (step === 1) {
      const err = validateStep1();
      if (err) {
        setError(err);
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      const err = validateStep2();
      if (err) {
        setError(err);
        return;
      }
      setStep(3);
    }
  }

  function validateAndSelectFile(file) {
    setError('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError(`Invalid file '${file.name}': only .pdf files are accepted.`);
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setError(`Invalid file '${file.name}': file is empty (0 bytes).`);
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setError(
        `File '${file.name}' is ${(file.size / (1024 * 1024)).toFixed(1)} MiB, exceeding the 50 MiB limit.`
      );
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    validateAndSelectFile(file);
  }

  function handleClearFile(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    setSelectedFile(null);
    setError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleDragEnter(event) {
    event.preventDefault();
    event.stopPropagation();
    if (isUploading) return;
    dragDepthRef.current += 1;
    setIsDragActive(true);
  }

  function handleDragOver(event) {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = isUploading ? 'none' : 'copy';
    }
    if (!isUploading && !isDragActive) {
      setIsDragActive(true);
    }
  }

  function handleDragLeave(event) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragActive(false);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragActive(false);
    if (isUploading) return;

    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      setError('Please drop only one PDF file at a time.');
      return;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    validateAndSelectFile(files[0]);
  }

  async function handleSubmitUpload(publishNow) {
    setError('');
    const err1 = validateStep1();
    if (err1) {
      setError(err1);
      return;
    }
    const err2 = validateStep2();
    if (err2) {
      setError(err2);
      return;
    }
    if (!selectedFile) {
      setError('Please choose a PDF file to upload.');
      return;
    }

    setResult(null);
    setUploadProgress(0);

    try {
      const outcome = await uploadSinglePaperPipeline({
        file: selectedFile,
        conductingInstitutionId: institutionId,
        examinationCategoryId: categoryId,
        assessmentTypeId: isInternalExam ? assessmentTypeId : null,
        academicProgramId: programId,
        academicSchemeId: schemeId,
        semesterId,
        schemeSubjectId: selectedSubject.kind === 'scheme' ? selectedSubject.id : null,
        offeringLocalSubjectId: selectedSubject.kind === 'local' ? selectedSubject.id : null,
        examinationYear: Number(examYear),
        examinationSession: examSession.trim(),
        studentCategories,
        title,
        publishNow,
        onStageChange: setStage,
        onUploadProgress: setUploadProgress,
      });

      setResult(outcome);
      onPaperCreated?.(outcome.paper);
    } catch (err) {
      setStage('idle');
      setError(err?.message || 'Upload failed.');
    }
  }

  function handleResetForAnother() {
    setSelectedFile(null);
    setIsDragActive(false);
    dragDepthRef.current = 0;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setResult(null);
    setStage('idle');
    setUploadProgress(0);
    setTitle('');
    setError('');
    setStep(2);
  }

  const isUploading =
    stage === 'creating_intent' ||
    stage === 'uploading' ||
    stage === 'finalizing' ||
    stage === 'publishing';

  return (
    <section className={styles.wizardCard} aria-label="Single paper upload wizard">
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>Single Paper Upload</h2>
          <p className={styles.panelCardSubtitle}>
            Step-by-step guided upload using signed Storage URLs, PDF verification, SHA-256 deduplication, and optional immediate publish.
          </p>
        </div>
      </div>

      <div className={styles.wizardStepper} role="list" aria-label="Upload steps">
        {STEPS.map((s) => {
          const isActive = step === s.id;
          const isDone = step > s.id || (s.id === 3 && stage === 'done');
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

      {result ? (
        <div className={styles.alertSuccess} role="status">
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            <strong>
              {result.published
                ? 'Paper uploaded, finalized, and published!'
                : 'Paper uploaded and saved as unpublished draft.'}
            </strong>
            <span>
              Paper ID: <code>{result.paper?.id}</code> · Path:{' '}
              <code>{result.paper?.storage_path}</code>
            </span>
            {result.published ? (
              <span>
                Phase 7 AI Extraction:{' '}
                <strong>
                  {result.aiJob?.paused
                    ? 'Paused (paper published without calling Gemini)'
                    : result.aiJob?.enqueued
                      ? `Queued automatically (job ${result.aiJob.job_id || 'pending'})`
                      : result.aiJob?.status === 'already_completed'
                        ? 'Already extracted for this PDF checksum'
                        : result.aiJob?.status || 'Auto-enqueue triggered'}
                </strong>
                {result.aiJob?.paused
                  ? '.'
                  : '. The background worker processes queued papers automatically on its schedule.'}
              </span>
            ) : (
              <span>
                Draft papers remain hidden from students and are not queued for AI extraction until published from Manage Papers.
              </span>
            )}
            <div className={styles.actionRow} style={{ marginTop: '0.35rem' }}>
              <button
                type="button"
                className={styles.smallBtnPrimary}
                onClick={() => onSwitchToManage?.()}
              >
                Open in Manage Papers
              </button>
              <button
                type="button"
                className={styles.smallBtn}
                onClick={handleResetForAnother}
              >
                Upload Another Paper
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-inst">
                Conducting Institution
              </label>
              {role === 'super_admin' ? (
                <select
                  id="single-inst"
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
                  id="single-inst"
                  type="text"
                  className={styles.input}
                  value={
                    selectedInstitution
                      ? `${selectedInstitution.name} (${selectedInstitution.code})`
                      : institutionId
                  }
                  disabled
                />
              )}
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-program">
                Academic Program
              </label>
              <select
                id="single-program"
                className={styles.selectInput}
                value={programId}
                onChange={(e) => handleProgramChange(e.target.value)}
                disabled={!institutionId}
              >
                <option value="">
                  {availablePrograms.length === 0
                    ? 'No active offerings/schemes for this institution'
                    : 'Select program...'}
                </option>
                {availablePrograms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-scheme">
                Academic Scheme
              </label>
              <select
                id="single-scheme"
                className={styles.selectInput}
                value={schemeId}
                onChange={(e) => handleSchemeChange(e.target.value)}
                disabled={!programId}
              >
                <option value="">
                  {programId && availableSchemes.length === 0
                    ? 'No adopted or authority schemes found'
                    : 'Select scheme...'}
                </option>
                {availableSchemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-semester">
                Semester
              </label>
              <select
                id="single-semester"
                className={styles.selectInput}
                value={semesterId}
                onChange={(e) => handleSemesterChange(e.target.value)}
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

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="single-subject">
              Subject (Scheme-Wide &amp; Local Electives)
            </label>
            <select
              id="single-subject"
              className={styles.selectInput}
              value={subjectValue}
              onChange={(e) => {
                setSubjectValue(e.target.value);
                setError('');
              }}
              disabled={!semesterId}
            >
              <option value="">
                {semesterId && availableSubjects.length === 0
                  ? 'No subjects configured for this semester yet'
                  : 'Select subject...'}
              </option>
              {availableSubjects.map((subj) => (
                <option key={subj.value} value={subj.value}>
                  {subj.label}
                </option>
              ))}
            </select>
            <span className={styles.metaSubtext}>
              Includes both shared authority scheme subjects and local electives registered under this institution’s offering.
            </span>
          </div>

          <div className={styles.wizardFooter}>
            <span className={styles.metaSubtext}>Step 1 of 3 · Academic hierarchy</span>
            <button type="button" className={styles.primaryBtn} onClick={handleNextStep}>
              Continue to Exam Details →
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-category">
                Examination Category
              </label>
              <select
                id="single-category"
                className={styles.selectInput}
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
              >
                {examinationCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.display_name} ({cat.category_code})
                  </option>
                ))}
              </select>
            </div>

            {isInternalExam ? (
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="single-assessment-type">
                  Assessment Type (Institution-Owned)
                </label>
                <select
                  id="single-assessment-type"
                  className={styles.selectInput}
                  value={assessmentTypeId}
                  onChange={(e) => {
                    setAssessmentTypeId(e.target.value);
                    setError('');
                  }}
                >
                  <option value="">
                    {availableAssessmentTypes.length === 0
                      ? 'No assessment types configured for this institution'
                      : 'Select assessment type...'}
                  </option>
                  {availableAssessmentTypes.map((at) => (
                    <option key={at.id} value={at.id}>
                      {at.name} ({at.code})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-year">
                Examination Year
              </label>
              <input
                id="single-year"
                type="number"
                min={1900}
                max={2200}
                className={styles.input}
                value={examYear}
                onChange={(e) => handleYearChange(e.target.value)}
                placeholder="e.g. 2025"
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-session">
                Examination Session (Must Include Year)
              </label>
              <input
                id="single-session"
                type="text"
                className={styles.input}
                value={examSession}
                onChange={(e) => {
                  setExamSession(e.target.value);
                  setError('');
                }}
                placeholder={`e.g. May-June ${examYear || '2025'}`}
              />
            </div>
          </div>

          <div className={styles.actionRow}>
            <span className={styles.metaSubtext}>Quick session presets:</span>
            {SESSION_CHIPS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={styles.smallBtn}
                onClick={() => setExamSession(formatSessionWithYear(preset, examYear))}
              >
                {formatSessionWithYear(preset, examYear)}
              </button>
            ))}
          </div>

          <div
            className={sessionValidation.valid ? styles.infoBanner : styles.warningBanner}
            role="status"
          >
            <div
              className={
                sessionValidation.valid ? styles.infoBannerTitle : styles.warningBannerTitle
              }
            >
              {sessionValidation.valid
                ? 'Session & Canonical Storage Path Validated'
                : 'Year Required in Examination Session (Prevents 409 Path Collision)'}
            </div>
            <p
              className={
                sessionValidation.valid ? styles.infoBannerText : styles.warningBannerText
              }
            >
              {sessionValidation.valid ? (
                <>
                  Storage key preview: <code>{storagePathPreview}</code>
                </>
              ) : (
                sessionValidation.error
              )}
            </p>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <span className={styles.label}>Student Eligibility Category (Decision D5)</span>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', paddingTop: '0.35rem' }}>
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
                  <span>
                    Private {isInternalExam ? '(Disabled for Internal Exams)' : ''}
                  </span>
                </label>
              </div>
              {isInternalExam ? (
                <span className={styles.metaSubtext}>
                  Decision D5 locks Internal Exams to Regular students only (enforced by database trigger).
                </span>
              ) : null}
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-title">
                Optional Display Title
              </label>
              <input
                id="single-title"
                type="text"
                className={styles.input}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Optional custom paper title"
              />
            </div>
          </div>

          <div className={styles.wizardFooter}>
            <button type="button" className={styles.secondaryBtn} onClick={() => setStep(1)}>
              ← Back
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={handleNextStep}
              disabled={!sessionValidation.valid}
            >
              Continue to PDF Selection →
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div style={{ display: 'grid', gap: '1.1rem' }}>
          <div className={styles.profileGrid}>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Institution</span>
              <span className={styles.profileValue}>
                {selectedInstitution?.name} ({selectedInstitution?.code})
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Program · Scheme · Semester</span>
              <span className={styles.profileValue}>
                {selectedProgram?.code} · {selectedScheme?.code} · Sem {selectedSemester?.semester_number}
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Subject</span>
              <span className={styles.profileValue}>{selectedSubject?.label}</span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Exam &amp; Session</span>
              <span className={styles.profileValue}>
                {selectedCategory?.display_name}
                {selectedAssessmentType ? ` (${selectedAssessmentType.name})` : ''} · {examSession} (
                {examYear})
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Student Eligibility</span>
              <span className={styles.profileValue}>{studentCategories.join(', ')}</span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Canonical Storage Path</span>
              <span className={styles.profileValue}>
                <code>{storagePathPreview}</code>
              </span>
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="single-pdf-file">
              Select Question Paper PDF (Max 50 MiB)
            </label>
            <div
              role="button"
              tabIndex={isUploading ? -1 : 0}
              aria-label="Drag and drop a PDF file here, or click to browse"
              aria-disabled={isUploading}
              className={[
                styles.pdfDropZone,
                isDragActive ? styles.pdfDropZoneActive : '',
                selectedFile ? styles.pdfDropZoneHasFile : '',
                isUploading ? styles.pdfDropZoneDisabled : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => {
                if (!isUploading) fileInputRef.current?.click();
              }}
              onKeyDown={(e) => {
                if (!isUploading && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                id="single-pdf-file"
                type="file"
                accept=".pdf,application/pdf"
                className={styles.srOnlyInput}
                disabled={isUploading}
                onChange={handleFileChange}
              />

              <div
                className={`${styles.pdfDropIcon} ${selectedFile ? styles.pdfDropIconReady : ''}`}
                aria-hidden="true"
              >
                {selectedFile ? (
                  <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2.2}
                      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                ) : (
                  <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                    />
                  </svg>
                )}
              </div>

              {selectedFile ? (
                <>
                  <div className={styles.pdfDropTitle}>{selectedFile.name}</div>
                  <div className={styles.pdfDropSubtitle}>
                    {selectedFile.size >= 1024 * 1024
                      ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MiB`
                      : `${(selectedFile.size / 1024).toFixed(1)} KiB`}{' '}
                    · Drop another PDF here or click to replace
                  </div>
                  <div className={styles.pdfDropActions}>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      disabled={isUploading}
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                    >
                      Replace PDF
                    </button>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      disabled={isUploading}
                      onClick={handleClearFile}
                    >
                      Clear
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.pdfDropTitle}>
                    {isDragActive
                      ? 'Drop the PDF file here'
                      : 'Drag and drop a PDF here, or click to browse'}
                  </div>
                  <div className={styles.pdfDropSubtitle}>
                    Only .pdf files up to 50 MiB are accepted
                  </div>
                </>
              )}
            </div>
          </div>

          {isUploading ? (
            <div className={styles.infoBanner} role="status">
              <div className={styles.infoBannerTitle}>
                {stage === 'creating_intent' && '1/3 Creating upload intent & draft record...'}
                {stage === 'uploading' && `2/3 Uploading PDF to Storage (${uploadProgress}%)...`}
                {stage === 'finalizing' && '3/3 Verifying %PDF- header, SHA-256 & canonical path...'}
                {stage === 'publishing' && 'Publishing paper & queueing AI extraction...'}
              </div>
              <div
                style={{
                  height: '8px',
                  borderRadius: '999px',
                  background: 'var(--bg-obsidian)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${stage === 'uploading' ? uploadProgress : 100}%`,
                    height: '100%',
                    background: 'var(--accent-primary)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>
            </div>
          ) : null}

          <div className={styles.wizardFooter}>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={isUploading}
              onClick={() => setStep(2)}
            >
              ← Back
            </button>
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={isUploading || !selectedFile}
                onClick={() => handleSubmitUpload(false)}
              >
                Upload &amp; Save as Draft
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={isUploading || !selectedFile}
                onClick={() => handleSubmitUpload(true)}
              >
                Upload &amp; Publish Now
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
