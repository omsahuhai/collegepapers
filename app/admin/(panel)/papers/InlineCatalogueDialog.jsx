'use client';

import React, { useEffect, useRef, useState } from 'react';
import { COURSE_CATEGORIES } from '../../../../lib/admin/academic-fields.mjs';
import styles from '../../../../styles/admin/admin.module.css';

export default function InlineCatalogueDialog({ kind, context, candidates, onClose, onCreated }) {
  const dialogRef = useRef(null);
  const lockRef = useRef(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [credits, setCredits] = useState('');
  const [periodKind, setPeriodKind] = useState(candidates[0]?.period_kind || 'semester');
  const [courseCategory, setCourseCategory] = useState('');
  const [error, setError] = useState('');
  const [existingRecord, setExistingRecord] = useState(null);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const isSemester = kind === 'semester';
  const isAssessment = kind === 'assessment';
  const isLocal = kind === 'local';
  const title = isSemester ? 'Add academic period' : isAssessment ? 'Add assessment type' : isLocal ? 'Add local elective' : 'Add shared subject';
  const matches = candidates.filter((item) => {
    const term = (isSemester ? number : code).trim().toLowerCase();
    if (!term) return false;
    return String(isSemester ? item.semester_number : item.subject_code || item.code || '').toLowerCase() === term;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || lockRef.current || matches.length || unknown) return;
    lockRef.current = true;
    setBusy(true);
    setError('');
    setExistingRecord(null);
    const path = isSemester ? 'semesters' : isAssessment ? 'assessment-types' : isLocal ? 'local-subjects' : 'subjects';
    const payload = isSemester
      ? { academic_scheme_id: context.schemeId, semester_number: Number(number), period_kind: periodKind }
      : isAssessment
        ? { institution_id: context.institutionId, examination_category_id: context.categoryId, code: code.trim(), name: name.trim() }
        : isLocal
          ? { institution_course_offering_id: context.offeringId, semester_id: context.semester.id, subject_code: code.trim(), subject_name: name.trim(), course_category: courseCategory || null, credits: credits === '' ? null : Number(credits) }
          : { academic_scheme_id: context.schemeId, semester_number: context.semester.semester_number, period_kind: context.semester.period_kind, subject_code: code.trim(), subject_name: name.trim(), course_category: courseCategory || null, credits: credits === '' ? null : Number(credits) };
    try {
      const searchResponse = await fetch('/api/admin/' + path, { cache: 'no-store' });
      if (!searchResponse.ok) {
        setError('Could not check existing records. Try again.');
        return;
      }
      const searchData = await searchResponse.json();
      const records = isSemester ? searchData.semesters : isAssessment ? searchData.assessmentTypes : isLocal ? searchData.localSubjects : searchData.schemeSubjects;
      const existing = (records || []).find((item) => {
        if (isSemester) return item.academic_scheme_id === context.schemeId && Number(item.semester_number) === Number(number);
        if (isAssessment) return item.institution_id === context.institutionId && item.examination_category_id === context.categoryId && item.code.toLowerCase() === code.trim().toLowerCase();
        if (isLocal) return item.institution_course_offering_id === context.offeringId && item.semester_id === context.semester.id && item.subject_code.toLowerCase() === code.trim().toLowerCase();
        return item.academic_scheme_id === context.schemeId && item.semester_id === context.semester.id && item.subject_code.toLowerCase() === code.trim().toLowerCase();
      });
      if (existing) {
        setExistingRecord(existing);
        setError(existing.is_active === false ? 'A matching inactive record exists. Ask an administrator to review it.' : 'A matching record already exists.');
        return;
      }
      const response = await fetch('/api/admin/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.data?.id) {
        setError(result.error || 'Unable to save. Check the details and try again.');
        return;
      }
      onCreated(result.data);
    } catch {
      setUnknown(true);
      setError('The result could not be confirmed. Close this dialog and refresh the catalogue before trying again.');
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog className={styles.catalogueDialog} ref={dialogRef} aria-labelledby="catalogue-dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={handleSubmit} className={styles.formGrid}>
        <h2 id="catalogue-dialog-title">{title}</h2>
        <p>{isLocal ? 'This elective belongs only to this institution’s course.' : isAssessment ? 'This assessment type belongs to the selected institution.' : 'This change applies to the selected shared academic scheme and its adopting institutions.'}</p>
        {isSemester ? (
          <>
            <label>Academic period<select className={styles.selectInput} value={periodKind} onChange={e => setPeriodKind(e.target.value)}>
              <option value="semester">Semester</option>
              <option value="annual_part">Annual part</option>
              <option value="coursework">Coursework</option>
            </select></label>
            <label>Period number<input className={styles.input} type="number" min="1" max="30" required value={number} onChange={(event) => { setNumber(event.target.value); setExistingRecord(null); }} /></label>
          </>
        ) : (
          <>
            <label>Code<input className={styles.input} required value={code} onChange={(event) => { setCode(event.target.value); setExistingRecord(null); }} /></label>
            <label>Name<input className={styles.input} required value={name} onChange={(event) => setName(event.target.value)} /></label>
            {!isAssessment && <label>Course category<select className={styles.selectInput} value={courseCategory} onChange={e => setCourseCategory(e.target.value)}>
              <option value="">Unspecified</option>
              {COURSE_CATEGORIES.map(code => <option key={code} value={code}>{code}</option>)}
            </select></label>}
            {!isAssessment ? <label>Credits (optional)<input className={styles.input} type="number" min="0" step="any" value={credits} onChange={(event) => setCredits(event.target.value)} /></label> : null}
          </>
        )}
        {matches.length ? <p role="alert">This code or semester number already exists. {matches[0].is_active === false ? 'Ask an administrator to review the inactive record.' : <button type="button" className={styles.smallBtn} onClick={() => onCreated(matches[0])}>Use existing {matches[0].subject_name || matches[0].name || `semester ${matches[0].semester_number}`}</button>}</p> : null}
        {error ? <p className={styles.alertError} role="alert">{error}</p> : null}
        {existingRecord && existingRecord.is_active !== false ? <button type="button" className={styles.smallBtn} onClick={() => onCreated(existingRecord)}>Use existing {existingRecord.subject_name || existingRecord.name || `semester ${existingRecord.semester_number}`}</button> : null}
        <div className={styles.actionRow}>
          <button type="button" className={styles.secondaryBtn} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={styles.primaryBtn} disabled={busy || unknown || matches.length > 0}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
}
