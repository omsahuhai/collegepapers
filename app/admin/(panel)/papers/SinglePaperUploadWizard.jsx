'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { encodePaperShareToken } from '../../../../lib/share.js';
import InlineCatalogueDialog from './InlineCatalogueDialog.jsx';
import CourseSetupDialog from './CourseSetupDialog.jsx';
import styles from '../../../../styles/admin/admin.module.css';
import {
  formatSessionWithYear,
  MAX_PDF_SIZE_BYTES,
  validateSessionIncludesYear,
} from '../../../../lib/admin/paper-guards.js';
import {
  getAvailableAssessmentTypesForInstitution,
  getAvailableProgramsForInstitution,
  getAvailableSchemesForSelection,
  getAvailableSemestersForScheme,
  getAvailableSubjectsForSelection,
  uploadSinglePaperPipeline,
  uploadFileToSignedUrl,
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
  institutions: initialInstitutions = [],
  programs: initialPrograms = [],
  schemes: initialSchemes = [],
  semesters: initialSemesters = [],
  schemeSubjects: initialSchemeSubjects = [],
  offerings: initialOfferings = [],
  adoptions: initialAdoptions = [],
  localSubjects: initialLocalSubjects = [],
  assessmentTypes: initialAssessmentTypes = [],
  examinationCategories = [],
  initialContext = null,
  onPaperCreated,
  onDirtyChange,
  onSwitchToManage,
}) {
  const [institutions, setInstitutions] = useState(initialInstitutions);
  const [programs, setPrograms] = useState(initialPrograms);
  const [schemes, setSchemes] = useState(initialSchemes);
  const [offerings, setOfferings] = useState(initialOfferings);
  const [adoptions, setAdoptions] = useState(initialAdoptions);
  const [setupKind, setSetupKind] = useState(null);
  const [institutionSearch, setInstitutionSearch] = useState('');
  const [semesters, setSemesters] = useState(initialSemesters);
  const [schemeSubjects, setSchemeSubjects] = useState(initialSchemeSubjects);
  const [localSubjects, setLocalSubjects] = useState(initialLocalSubjects);
  const [assessmentTypes, setAssessmentTypes] = useState(initialAssessmentTypes);
  const [dialogKind, setDialogKind] = useState(null);

  const defaultInstId =
    role === 'super_admin'
      ? ''
      : scopedInstitutionId || institutions[0]?.id || '';


  const [step, setStep] = useState(1);
  const validInstitutionId = institutions.some((item) => item.id === initialContext?.institutionId) ? initialContext.institutionId : defaultInstId;
  const validPrograms = getAvailableProgramsForInstitution({ institutionId: validInstitutionId, programs, offerings, schemes });
  const validProgramId = validPrograms.some((item) => item.id === initialContext?.programId) ? initialContext.programId : '';
  const validSchemes = getAvailableSchemesForSelection({ institutionId: validInstitutionId, programId: validProgramId, schemes, offerings, adoptions });
  const validSchemeId = validSchemes.some((item) => item.id === initialContext?.schemeId) ? initialContext.schemeId : '';
  const validSemesters = getAvailableSemestersForScheme({ schemeId: validSchemeId, semesters });
  const validSemesterId = validSemesters.some((item) => item.id === initialContext?.semesterId) ? initialContext.semesterId : '';
  const validSubjects = getAvailableSubjectsForSelection({ institutionId: validInstitutionId, programId: validProgramId, schemeId: validSchemeId, semesterId: validSemesterId, schemeSubjects, localSubjects, offerings, adoptions });
  const validSubject = validSubjects.find((item) => item.value === initialContext?.subjectValue);
  const [institutionId, setInstitutionId] = useState(validInstitutionId);
  const [programId, setProgramId] = useState(validProgramId);
  const [schemeId, setSchemeId] = useState(validSchemeId);
  const [semesterId, setSemesterId] = useState(validSemesterId);
  const [subjectValue, setSubjectValue] = useState(validSubject?.value || ''); // 'scheme:<uuid>' | 'local:<uuid>'

  const [categoryId, setCategoryId] = useState('');
  const [assessmentTypeId, setAssessmentTypeId] = useState('');
  const [examYear, setExamYear] = useState('');
  const [examSession, setExamSession] = useState('');
  const [studentCategories, setStudentCategories] = useState([]);
  const [title, setTitle] = useState('');

  const [selectedFile, setSelectedFile] = useState(null);
  const [pdfPreview, setPdfPreview] = useState(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState('');
  const errorRef = useRef(null);
  const [stage, setStage] = useState('idle'); // idle | creating_intent | uploading | finalizing | publishing | done
  const [uploadProgress, setUploadProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [studentLink, setStudentLink] = useState(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const isDirty = !result && Boolean(selectedFile || examYear || examSession || title || categoryId ||
    studentCategories.length || (!initialContext && (programId || schemeId || semesterId || subjectValue)));

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => {
    if (pdfPreview) URL.revokeObjectURL(pdfPreview);
  }, [pdfPreview]);

  useEffect(() => {
    if (!result?.published || !result.paper?.id) return undefined;
    let active = true;
    const category = studentCategories.includes('regular') ? 'regular' : 'private';
    const token = encodePaperShareToken(result.paper.id, category);
    fetch(`/api/papers/by-id?id=${encodeURIComponent(result.paper.id)}&student_category=${category}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (active && data?.found && token) setStudentLink(`/p/${token}`); })
      .catch(() => {});
    return () => { active = false; };
  }, [result, studentCategories]);

  useEffect(() => {
    if (!isDirty) return undefined;
    function warnBeforeLeaving(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    function warnBeforeNavigation(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin || destination.href === window.location.href) return;
      if (!window.confirm('Leave this upload? Your selected PDF and form details will be lost.')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', warnBeforeLeaving);
    document.addEventListener('click', warnBeforeNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving);
      document.removeEventListener('click', warnBeforeNavigation, true);
    };
  }, [isDirty]);

  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);
  const submissionRef = useRef(false);
  const intentRef = useRef(null);
  const [interrupted, setInterrupted] = useState(false);
  const [paperId, setPaperId] = useState(null);
  const [lastPhase, setLastPhase] = useState(null);
  const [publishRequested, setPublishRequested] = useState(false);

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
      setAssessmentTypeId('');
    } else {
      setAssessmentTypeId('');
      setStudentCategories([]);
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
    setPdfPreview(URL.createObjectURL(file));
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

    if (submissionRef.current || interrupted) return;
    submissionRef.current = true;
    setPublishRequested(publishNow);
    setPaperId(null);
    intentRef.current = null;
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
        onStageChange: (nextStage) => { setStage(nextStage); setLastPhase(nextStage); },
        onPaperId: setPaperId,
        onIntent: (intent) => { intentRef.current = intent; },
        onUploadProgress: setUploadProgress,
      });

      setResult(outcome);
      onPaperCreated?.(outcome.paper);
    } catch (err) {
      setStage('idle');
      if (err?.code === 'PAPER_INTENT_DUPLICATE_NO_WRITE') {
        setError(err.message);
      } else {
        setInterrupted(true);
        setError((err?.message || 'Upload failed.') + ' Check the Papers library before starting another upload.');
      }
    } finally {
      submissionRef.current = false;
    }
  }

  async function recoverPaper() {
    if (!paperId || submissionRef.current) return;
    submissionRef.current = true;
    setStage('finalizing');
    setError('');
    try {
      const response = await fetch(`/api/admin/papers/${encodeURIComponent(paperId)}/upload-status`, { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to check the paper.');
      let status = data.status;
      if (status === 'pending' && (lastPhase === 'finalizing' || lastPhase === 'uploading')) {
        const finalizePaper = async () => {
          const response = await fetch('/api/upload/finalize', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paper_id: paperId }),
          });
          return { response, data: await response.json().catch(() => ({})) };
        };
        let attempt = await finalizePaper();
        if (!attempt.response.ok && lastPhase === 'uploading' &&
            attempt.response.status === 400 && attempt.data.error === 'Uploaded object could not be read.' &&
            intentRef.current?.signedUrl && selectedFile) {
          setStage('uploading');
          await uploadFileToSignedUrl(intentRef.current.signedUrl, selectedFile, setUploadProgress);
          setStage('finalizing');
          attempt = await finalizePaper();
        }
        if (!attempt.response.ok || !attempt.data.success) {
          throw new Error(attempt.data.error || 'Finalization could not be confirmed.');
        }
        status = 'draft';
      }
      if (status === 'draft' && publishRequested) {
        setStage('publishing');
        const publish = await fetch('/api/papers/publish', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paper_id: paperId }),
        });
        const result = await publish.json().catch(() => ({}));
        if (!publish.ok || !result.success) throw new Error(result.error || 'Publication could not be confirmed.');
        status = 'published';
      }
      if (status === 'pending') throw new Error('The PDF upload is incomplete. Check the existing draft in Papers before starting again.');
      setResult({ paper: { id: paperId }, published: status === 'published' });
      setInterrupted(false);
      setStage('done');
      onPaperCreated?.({ id: paperId });
    } catch (recoveryError) {
      setStage('idle');
      setError(recoveryError.message || 'Could not check this paper. Try checking its status again.');
    } finally {
      submissionRef.current = false;
    }
  }

  function handleResetForAnother() {
    setSelectedFile(null);
    setPdfPreview(null);
    setIsDragActive(false);
    dragDepthRef.current = 0;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setResult(null);
    setStudentLink(null);
    setPaperId(null);
    intentRef.current = null;
    setStage('idle');
    setUploadProgress(0);
    setTitle('');
    setError('');
    setSubjectValue('');
    setStep(1);
  }

  const matchingOfferings = offerings.filter((item) =>
    item.institution_id === institutionId && item.academic_program_id === programId &&
    adoptions.some((adoption) => adoption.institution_course_offering_id === item.id && adoption.academic_scheme_id === schemeId)
  );
  const selectedOffering = matchingOfferings.length === 1 ? matchingOfferings[0] : null;
  const dialogCandidates = dialogKind === 'semester' ? availableSemesters
    : dialogKind === 'shared' ? schemeSubjects.filter((item) => item.academic_scheme_id === schemeId && item.semester_id === semesterId)
      : dialogKind === 'local' ? localSubjects.filter((item) => item.institution_course_offering_id === selectedOffering?.id && item.semester_id === semesterId)
        : assessmentTypes.filter((item) => item.institution_id === institutionId && item.examination_category_id === categoryId);

  const isUploading =
    stage === 'creating_intent' ||
    stage === 'uploading' ||
    stage === 'finalizing' ||
    stage === 'publishing' || interrupted;

  return (
    <section className={styles.wizardCard} aria-label="Single paper upload wizard">
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>Single Paper Upload</h2>
          <p className={styles.panelCardSubtitle}>
            Choose the academic context, examination details, and PDF.
          </p>
        </div>
      </div>

      {setupKind ? (
        <CourseSetupDialog
          key={setupKind}
          kind={setupKind}
          institutionId={institutionId}
          programId={programId}
          existingOfferings={offerings}
          existingAdoptions={adoptions}
          onClose={() => setSetupKind(null)}
          onCreated={(row, references) => {
            if (setupKind === 'institution') { setInstitutions((items) => [...items.filter((item) => item.id !== row.id), row]); handleInstitutionChange(row.id); }
            if (setupKind === 'program') { setPrograms((items) => [...items.filter((item) => item.id !== row.id), row]); }
            if (setupKind === 'offering') { setOfferings((items) => [...items.filter((item) => item.id !== row.id), row]); setPrograms(references.programs); handleProgramChange(row.academic_program_id); }
            if (setupKind === 'adoption') {
              setAdoptions((items) => [...items, row]);
              setPrograms(references.programs);
              setProgramId(references.selectedProgram);
              setSchemes((items) => [...items.filter((item) => item.id !== references.selectedScheme), ...references.schemes.filter((item) => item.id === references.selectedScheme)]);
              setSemesters((items) => [...items.filter((item) => item.academic_scheme_id !== references.selectedScheme), ...references.schemeSemesters.filter((item) => item.academic_scheme_id === references.selectedScheme)]);
              setSchemeSubjects((items) => [...items.filter((item) => item.academic_scheme_id !== references.selectedScheme), ...references.schemeSubjects.filter((item) => item.academic_scheme_id === references.selectedScheme)]);
              setSchemeId(references.selectedScheme);
              setSemesterId('');
              setSubjectValue('');
            }
            setSetupKind(null);
          }}
        />
      ) : null}
      {dialogKind ? (
        <InlineCatalogueDialog
          key={dialogKind}
          kind={dialogKind}
          context={{ institutionId, schemeId, semester: selectedSemester, categoryId, offeringId: selectedOffering?.id }}
          candidates={dialogCandidates}
          onClose={() => setDialogKind(null)}
          onCreated={(row) => {
            if (dialogKind === 'semester') { setSemesters((items) => [...items.filter((item) => item.id !== row.id), row]); setSemesterId(row.id); setSubjectValue(''); }
            if (dialogKind === 'shared') { setSchemeSubjects((items) => [...items.filter((item) => item.id !== row.id), row]); setSubjectValue('scheme:' + row.id); }
            if (dialogKind === 'local') { setLocalSubjects((items) => [...items.filter((item) => item.id !== row.id), row]); setSubjectValue('local:' + row.id); }
            if (dialogKind === 'assessment') { setAssessmentTypes((items) => [...items.filter((item) => item.id !== row.id), row]); setAssessmentTypeId(row.id); }
            setDialogKind(null);
          }}
        />
      ) : null}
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
        <div ref={errorRef} className={styles.alertError} role="alert" tabIndex={-1}>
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
            <div className={styles.actionRow} style={{ marginTop: '0.35rem' }}>
              <a href={`/admin/papers?paper_id=${encodeURIComponent(result.paper.id)}`} className={styles.smallBtnPrimary}>View Paper</a>
              {studentLink ? <Link href={studentLink} target="_blank" className={styles.smallBtn}>View as Student</Link> : null}
              {onSwitchToManage ? <button type="button" className={styles.smallBtn} onClick={onSwitchToManage}>Return to Papers</button> : <Link href="/admin/papers" className={styles.smallBtn}>Return to Papers</Link>}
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
          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="paper-early-pdf">Select PDF</label>
            <input id="paper-early-pdf" className={styles.input} type="file" accept="application/pdf,.pdf" onChange={handleFileChange} />
            {selectedFile ? <span>{selectedFile.name} {pdfPreview ? <a href={pdfPreview} target="_blank" rel="noopener noreferrer">Preview PDF</a> : null}</span> : null}
          </div>
          <div className={styles.formGrid}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="single-inst">
                Conducting Institution
              </label>
              {role === 'super_admin' ? (
                <>
                <input type="search" className={styles.input} aria-label="Search institutions" placeholder="Search institutions" value={institutionSearch} onChange={(event) => setInstitutionSearch(event.target.value)} />
                <select
                  id="single-inst"
                  className={styles.selectInput}
                  value={institutionId}
                  onChange={(e) => handleInstitutionChange(e.target.value)}
                >
                  <option value="">Select institution...</option>
                  {institutions.filter((inst) => inst.id === institutionId || (inst.name + ' ' + inst.code).toLowerCase().includes(institutionSearch.toLowerCase())).map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.code})
                    </option>
                  ))}
                </select>
                </>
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
              {role === 'super_admin' ? <button type="button" className={styles.smallBtn} onClick={() => setSetupKind('institution')}>+ Add institution</button> : null}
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
              {role === 'super_admin' ? <button type="button" className={styles.smallBtn} onClick={() => setSetupKind('program')}>+ Add course to catalogue</button> : null}
              {institutionId && role !== 'paper_editor' ? <button type="button" className={styles.smallBtn} onClick={() => setSetupKind('offering')}>+ Add course to institution</button> : null}
              {institutionId && role === 'paper_editor' && availablePrograms.length === 0 ? <span>Ask an institution administrator to configure a course.</span> : null}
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
              {programId && role !== 'paper_editor' ? <button type="button" className={styles.smallBtn} onClick={() => setSetupKind('adoption')}>+ Adopt existing scheme</button> : null}
              {programId && role === 'paper_editor' && availableSchemes.length === 0 ? <span>Ask an institution administrator to adopt a scheme.</span> : null}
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
              {schemeId && role === 'super_admin' ? <button type="button" className={styles.smallBtn} onClick={() => setDialogKind('semester')}>+ Add semester</button> : null}
              {schemeId && role !== 'super_admin' && availableSemesters.length === 0 ? <span>Ask a super administrator to add a semester to this shared scheme.</span> : null}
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
            <span className={styles.metaSubtext}>Shared subjects apply to the scheme. Local electives apply only to this institution’s course.</span>
            {semesterId && role === 'super_admin' ? <button type="button" className={styles.smallBtn} onClick={() => setDialogKind('shared')}>+ Add shared subject</button> : null}
            {semesterId && role !== 'paper_editor' && selectedOffering ? <button type="button" className={styles.smallBtn} onClick={() => setDialogKind('local')}>+ Add local elective</button> : null}
            {semesterId && role === 'paper_editor' && availableSubjects.length === 0 ? <span>Ask an institution administrator to add a local elective or a super administrator to add a shared subject.</span> : null}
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
                <option value="">Select exam type...</option>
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
                {role !== 'paper_editor' ? <button type="button" className={styles.smallBtn} onClick={() => setDialogKind('assessment')}>+ Add assessment type</button> : <span>Ask an institution administrator to add an assessment type if needed.</span>}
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
                ? 'Session confirmed'
                : 'Check examination session'}
            </div>
            <p
              className={
                sessionValidation.valid ? styles.infoBannerText : styles.warningBannerText
              }
            >
              {sessionValidation.valid ? (
'The session includes the examination year.'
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

          {interrupted ? (
            <div role="status">
              <p>The upload needs review. Check this paper before trying another upload.</p>
              {paperId ? (
                <>
                  <button type="button" className={styles.smallBtn} onClick={recoverPaper} disabled={stage === 'uploading' || stage === 'finalizing' || stage === 'publishing'}>Check and continue</button>{' '}
                  <a href={`/admin/papers?paper_id=${encodeURIComponent(paperId)}`}>Review this draft in Papers</a>
                </>
              ) : <a href="/admin/papers">Open Papers</a>}
            </div>
          ) : null}
          {isUploading && !interrupted ? (
            <div className={styles.infoBanner} role="status">
              <div className={styles.infoBannerTitle}>
                {stage === 'creating_intent' && 'Preparing paper...'}
                {stage === 'uploading' && `2/3 Uploading PDF to Storage (${uploadProgress}%)...`}
                {stage === 'finalizing' && 'Checking PDF...'}
                {stage === 'publishing' && 'Publishing paper...'}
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
