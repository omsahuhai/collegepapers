'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import CourseSetupDialog from './CourseSetupDialog.jsx';
import InlineCatalogueDialog from './InlineCatalogueDialog.jsx';
import { requestPaperUploadIntent, uploadFileToSignedUrl, uploadSinglePaperPipeline } from './paperUploadClient.js';
import {
  bulkOptions, editBulkMetadata, optionValue, selectedOption, suggestBulkMetadata, validateBulkRow,
} from './bulkPaperMetadata.js';

const academicFields = [
  ['institutionId', 'Institution'], ['programId', 'Program'], ['schemeId', 'Scheme'],
  ['semesterId', 'Semester'], ['subjectValue', 'Subject'],
];
const examFields = [['categoryId', 'Exam type'], ['assessmentTypeId', 'Assessment type']];
const commonFields = [
  ...academicFields, ...examFields, ['examYear', 'Examination year'],
  ['examSession', 'Session'], ['studentCategories', 'Student eligibility'],
];
const labels = {
  checking: 'Checking details', creating_intent: 'Preparing upload', uploading: 'Uploading',
  finalizing: 'Verifying PDF', pending: 'Check upload status', draft: 'Verified draft',
  publishing: 'Publishing', published: 'Published', duplicate: 'Possible replacement',
  failed: 'Check failed', skipped: 'Skipped',
};

function label(item) {
  return item?.label || item?.display_name || item?.name || '';
}

function editable(row) {
  return ['ready', 'duplicate', 'failed'].includes(row.status);
}

function readRecovery(key) {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(key) || '[]');
    return Array.isArray(stored) ? stored.filter((item) => item?.id && (item.paperId || item.clientUploadId)) : [];
  } catch {
    return [];
  }
}

async function jsonResponse(url, body) {
  const response = await fetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { cache: 'no-store' });
  return { response, data: await response.json().catch(() => ({})) };
}

export default function BulkPaperUploadWizard({ initialData, recoveryScope, onPapersChanged }) {
  const recoveryKey = 'collegepapers-bulk:' + recoveryScope;
  const [catalogue, setCatalogue] = useState(initialData);
  const [rows, setRows] = useState(() => readRecovery(recoveryKey).map((item) => ({ ...item, status: 'pending' })));
  const [selected, setSelected] = useState([]);
  const [editingId, setEditingId] = useState('');
  const [copyField, setCopyField] = useState('examSession');
  const [dialog, setDialog] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const running = useRef(false);
  const previews = useRef(new Map());
  const intents = useRef(new Map());
  const editorRef = useRef(null);
  const editRow = rows.find((row) => row.id === editingId && editable(row));
  const checks = new Map(rows.filter(editable).map((row) => [row.id, validateBulkRow(catalogue, row)]));
  const identities = new Map();
  for (const [id, payload] of checks) {
    if (payload.error) continue;
    const key = JSON.stringify([
      payload.assessmentTypeId ? payload.conductingInstitutionId : null,
      payload.academicSchemeId, payload.semesterId, payload.schemeSubjectId, payload.offeringLocalSubjectId,
      payload.examinationCategoryId, payload.assessmentTypeId,
      payload.examinationSession.toLowerCase().replace(/[^a-z0-9]/g, ''),
    ]);
    identities.set(key, [...(identities.get(key) || []), id]);
  }
  const repeated = new Set([...identities.values()].filter((ids) => ids.length > 1).flat());
  const chosen = rows.filter((row) => selected.includes(row.id));
  const uploadable = chosen.filter((row) => checks.has(row.id) && !checks.get(row.id).error && !repeated.has(row.id) && row.status !== 'duplicate');
  const publishable = chosen.filter((row) => row.status === 'draft');
  const editOptions = editRow ? bulkOptions(catalogue, editRow) : null;
  const isInternal = editRow && selectedOption(editOptions, editRow, 'categoryId')?.category_code === 'internal_exams';
  const hasUnfinished = busy || rows.some((row) => row.file && !['published', 'draft', 'skipped'].includes(row.status));

  useEffect(() => {
    const urls = previews.current;
    return () => { for (const url of urls.values()) URL.revokeObjectURL(url); };
  }, []);

  useEffect(() => {
    if (!hasUnfinished) return;
    function warn(event) { event.preventDefault(); }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnfinished]);

  function update(id, patch) {
    setRows((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  function journal(row, patch) {
    const entries = readRecovery(recoveryKey).filter((item) => item.id !== row.id);
    if (patch) entries.push({ id: row.id, name: row.name, ...patch });
    try {
      window.sessionStorage.setItem(recoveryKey, JSON.stringify(entries));
    } catch {
      setNotice('Browser storage is unavailable. Keep this tab open so you can check interrupted uploads.');
    }
  }

  function addFiles(files) {
    if (running.current) return;
    const added = Array.from(files, (file) => {
      const id = crypto.randomUUID();
      if (/\.pdf$/i.test(file.name)) {
        previews.current.set(id, URL.createObjectURL(new Blob([file], { type: 'application/pdf' })));
      }
      return { ...suggestBulkMetadata(catalogue, file.name), id, name: file.name, file, status: 'ready', preview: previews.current.get(id) };
    });
    if (added.length) setRows((items) => [...items, ...added]);
  }

  function change(row, patch, data = catalogue) {
    const next = editBulkMetadata(data, row, patch);
    update(row.id, { ...next, status: 'ready', error: '', existingPaperId: null });
  }

  function remove(row) {
    if (row.preview) URL.revokeObjectURL(row.preview);
    previews.current.delete(row.id);
    journal(row, null);
    setRows((items) => items.filter((item) => item.id !== row.id));
    setSelected((items) => items.filter((id) => id !== row.id));
  }

  async function run(work) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      await work();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function recordDraft(row, status, paperId) {
    intents.current.delete(row.id);
    journal(row, status === 'published' ? null : { paperId });
    update(row.id, { status, paperId, error: '' });
    onPapersChanged();
  }

  async function upload(row, checkOnly) {
    const payload = checks.get(row.id);
    let intentStarted = false;
    update(row.id, { status: 'checking', error: '', progress: 0 });
    try {
      await requestPaperUploadIntent({ ...payload, checkOnly: true });
      if (checkOnly) {
        update(row.id, { status: 'ready', error: 'Details checked.' });
        return;
      }
      journal(row, { clientUploadId: row.id });
      intentStarted = true;
      const result = await uploadSinglePaperPipeline({
        ...payload, clientUploadId: row.id,
        onStageChange: (status) => { if (status !== 'done') update(row.id, { status }); },
        onPaperId: (paperId) => {
          update(row.id, { paperId });
          journal(row, { paperId, clientUploadId: row.id });
        },
        onIntent: (intent) => intents.current.set(row.id, intent),
        onUploadProgress: (progress) => update(row.id, { progress }),
      });
      recordDraft(row, 'draft', result.paper.id);
    } catch (error) {
      const duplicate = error.code === 'PAPER_INTENT_DUPLICATE_NO_WRITE';
      if (duplicate) journal(row, null);
      update(row.id, {
        status: duplicate ? 'duplicate' : intentStarted ? 'pending' : 'failed',
        clientUploadId: intentStarted ? row.id : null, existingPaperId: error.existingPaperId, error: error.message,
      });
      if (intentStarted) onPapersChanged();
    }
  }

  async function recover(row) {
    try {
      const id = row.paperId || row.clientUploadId;
      const query = row.paperId ? '' : '?by=upload';
      const { response, data } = await jsonResponse(`/api/admin/papers/${id}/upload-status${query}`);
      if (!response.ok || !data.success) {
        throw new Error(response.status === 404 ? 'Upload could not be confirmed. Review Manage Papers before starting again.' : data.error || 'Could not check upload status.');
      }
      const paperId = data.id;
      update(row.id, { paperId });
      journal(row, { paperId });
      if (data.status !== 'pending') {
        recordDraft(row, data.status, paperId);
        return;
      }
      const finalize = () => jsonResponse('/api/upload/finalize', { paper_id: paperId });
      let attempt = await finalize();
      const intent = intents.current.get(row.id);
      if (attempt.response.status === 400 && attempt.data.error === 'Uploaded object could not be read.' && intent && row.file) {
        update(row.id, { status: 'uploading' });
        await uploadFileToSignedUrl(intent.signedUrl, row.file, (progress) => update(row.id, { progress }));
        update(row.id, { status: 'finalizing' });
        attempt = await finalize();
      }
      if (!attempt.response.ok || !attempt.data.success) throw new Error(attempt.data.error || 'The draft still needs review in Manage Papers.');
      recordDraft(row, 'draft', paperId);
    } catch (error) {
      update(row.id, { status: 'pending', error: error.message });
    }
  }

  async function publish(row) {
    update(row.id, { status: 'publishing', error: '' });
    try {
      const { response, data } = await jsonResponse('/api/papers/publish', { paper_id: row.paperId });
      if (!response.ok || !data.success) throw new Error(data.error || 'Publication could not be confirmed. Check the paper status.');
      recordDraft(row, 'published', row.paperId);
    } catch (error) {
      update(row.id, { status: 'pending', error: error.message });
      onPapersChanged();
    }
  }

  function catalogueCreated(record, references) {
    const upsert = (list, records) => [...list.filter((item) => !records.some((newItem) => newItem.id === item.id)), ...records];
    const data = { ...catalogue };
    const patch = {};
    switch (dialog) {
      case 'offering':
        data.offerings = upsert(data.offerings, [record]);
        data.programs = upsert(data.programs, references.programs);
        patch.programId = record.academic_program_id;
        break;
      case 'adoption':
        data.adoptions = upsert(data.adoptions, [record]);
        data.programs = upsert(data.programs, references.programs);
        data.schemes = upsert(data.schemes, references.schemes.filter((item) => item.id === references.selectedScheme));
        data.semesters = upsert(data.semesters, references.schemeSemesters.filter((item) => item.academic_scheme_id === references.selectedScheme));
        data.schemeSubjects = upsert(data.schemeSubjects, references.schemeSubjects.filter((item) => item.academic_scheme_id === references.selectedScheme));
        Object.assign(patch, { programId: references.selectedProgram, schemeId: references.selectedScheme });
        break;
      case 'semester':
        data.semesters = upsert(data.semesters, [record]);
        patch.semesterId = record.id;
        break;
      case 'shared':
        data.schemeSubjects = upsert(data.schemeSubjects, [record]);
        patch.subjectValue = 'scheme:' + record.id;
        break;
      case 'local':
        data.localSubjects = upsert(data.localSubjects, [record]);
        patch.subjectValue = 'local:' + record.id;
        break;
      case 'assessment':
        data.assessmentTypes = upsert(data.assessmentTypes, [record]);
        patch.assessmentTypeId = record.id;
        break;
    }
    setCatalogue(data);
    change(editRow, patch, data);
    setDialog('');
  }

  function openEdit(id) {
    setEditingId(id);
    requestAnimationFrame(() => { editorRef.current?.focus(); editorRef.current?.scrollIntoView({ block: 'nearest' }); });
  }

  function summary(options, row, fields) {
    return fields.map(([field]) => {
      const item = selectedOption(options, row, field);
      return field === 'semesterId' && item ? 'Sem ' + item.semester_number : label(item);
    }).filter(Boolean).join(' · ');
  }

  const role = initialData.role;
  const canSetUp = role !== 'paper_editor';
  const canEditScheme = role === 'super_admin';
  const offering = editOptions?.adoptedOfferings.length === 1 ? editOptions.adoptedOfferings[0] : null;
  const choose = (field, title) => (
    <label key={field} className={styles.fieldGroup}>{title}
      <select aria-label={title} className={styles.selectInput} value={editRow[field] || ''} disabled={!editOptions[field].length}
        onChange={(event) => change(editRow, { [field]: event.target.value })}>
        <option value="">Choose {title.toLowerCase()}</option>
        {editOptions[field].map((item) => <option key={optionValue(item)} value={optionValue(item)}>
          {field === 'semesterId' ? 'Sem ' + item.semester_number + ' · ' : ''}{label(item)}{item.code ? ' (' + item.code + ')' : ''}
        </option>)}
      </select>
    </label>
  );
  const setupAction = (kind, title) => <button type="button" className={styles.smallBtn} onClick={() => setDialog(kind)}>{title}</button>;
  const checkRows = (items, work) => run(async () => { for (const item of items) await work(item); });

  return (
    <section aria-label="Bulk paper upload" className={styles.workspaceStack}>
      <div className={styles.bulkDrop} onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files); }}>
        <label className={styles.fieldGroup}>Drop PDFs here or choose files
          <input type="file" accept=".pdf,application/pdf" multiple disabled={busy}
            onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} />
        </label>
        <p className={styles.metaSubtext}>Review filename suggestions and select the papers to upload as drafts. Each PDF can be up to 50 MiB.</p>
      </div>
      {notice && <p role="status">{notice}</p>}
      {rows.length > 0 && (
        <>
          <div className={styles.actionRow}>
            <button type="button" className={styles.smallBtn} disabled={busy} onClick={() => setSelected(
              selected.length ? [] : rows.filter((row) => row.status !== 'skipped' && row.status !== 'published').map((row) => row.id)
            )}>{selected.length ? 'Clear selection' : 'Select all'}</button>
            <button type="button" className={styles.smallBtn} disabled={busy || !uploadable.length}
              onClick={() => checkRows(uploadable, (row) => upload(row, true))}>Check selected</button>
            <button type="button" className={styles.smallBtnPrimary} disabled={busy || !uploadable.length}
              onClick={() => checkRows(uploadable, (row) => upload(row, false))}>Upload {uploadable.length || ''} as drafts</button>
            <button type="button" className={styles.smallBtnPrimary} disabled={busy || !publishable.length}
              onClick={() => checkRows(publishable, publish)}>Publish {publishable.length || ''} selected drafts</button>
          </div>
          <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Paper review table">
            <table className={`${styles.adminTable} ${styles.bulkTable}`}>
              <thead><tr><th scope="col">Select</th><th scope="col">PDF</th><th scope="col">Academic details</th><th scope="col">Exam</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {rows.map((row) => {
                  const options = bulkOptions(catalogue, row);
                  const existing = row.existingPaperId || row.paperId;
                  return (
                    <tr key={row.id}>
                      <td><input type="checkbox" aria-label={`Select ${row.name}`} checked={selected.includes(row.id)} disabled={busy || ['skipped', 'published'].includes(row.status)}
                        onChange={(event) => setSelected((items) => event.target.checked ? [...items, row.id] : items.filter((id) => id !== row.id))} /></td>
                      <td>{row.name}{row.preview && <div><a href={row.preview} target="_blank" rel="noopener noreferrer">Preview PDF</a></div>}</td>
                      <td>{summary(options, row, academicFields) || '—'}</td>
                      <td>{[summary(options, row, examFields), row.examSession || row.examYear, row.studentCategories?.join(' / ')].filter(Boolean).join(' · ') || '—'}</td>
                      <td>
                        <div aria-live="polite">
                          <span>{labels[row.status] || (repeated.has(row.id) ? 'Duplicate details in this batch' : checks.get(row.id)?.error || 'Ready for review')}</span>
                          {row.status === 'uploading' && <progress aria-label={`Uploading ${row.name}`} value={row.progress || 0} max="100" />}
                          {row.error && <div className={styles.metaSubtext}>{row.error}</div>}
                        </div>
                        <div className={styles.actionRow}>
                          {editable(row) && <>
                            <button type="button" className={styles.smallBtn} disabled={busy} onClick={() => openEdit(row.id)}>Edit details</button>
                            <button type="button" className={styles.smallBtn} disabled={busy} onClick={() => {
                              setSelected((items) => items.filter((id) => id !== row.id));
                              update(row.id, { status: 'skipped', previousStatus: row.status });
                            }}>Skip</button>
                          </>}
                          {row.status === 'pending' && <button type="button" className={styles.smallBtn} disabled={busy}
                            onClick={() => run(() => recover(row))}>Check and continue</button>}
                          {row.status === 'skipped' && <button type="button" className={styles.smallBtn} disabled={busy}
                            onClick={() => update(row.id, { status: row.previousStatus })}>Restore</button>}
                          {['skipped', 'published', 'draft'].includes(row.status) && <button type="button" className={styles.smallBtn} disabled={busy}
                            onClick={() => remove(row)}>Remove from batch</button>}
                          {existing && <a href={`/admin/papers?paper_id=${existing}`} target="_blank" rel="noopener noreferrer">Review paper</a>}
                          {!existing && ['duplicate', 'pending'].includes(row.status) && <a href="/admin/papers" target="_blank" rel="noopener noreferrer">Manage Papers</a>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {editRow && (
        <fieldset className={styles.bulkEditor} disabled={busy} ref={editorRef} tabIndex={-1}>
          <legend>Edit {editRow.name}</legend>
          <div className={styles.bulkFields}>
            {academicFields.map(([field, title]) => choose(field, title))}
            {choose('categoryId', 'Exam type')}
            {isInternal && choose('assessmentTypeId', 'Assessment type')}
            <label className={styles.fieldGroup}>Examination year
              <input className={styles.input} type="number" min="1900" max="2200" value={editRow.examYear || ''}
                onChange={(event) => change(editRow, { examYear: event.target.value })} />
            </label>
            <label className={styles.fieldGroup}>Session
              <input className={styles.input} value={editRow.examSession || ''} placeholder="e.g. Nov-Dec 2026"
                onChange={(event) => change(editRow, { examSession: event.target.value })} />
            </label>
          </div>
          <div className={styles.actionRow} role="group" aria-label="Student eligibility">
            {['regular', 'private'].map((category) => (
              <label key={category}><input type="checkbox" disabled={isInternal} checked={editRow.studentCategories?.includes(category) || false}
                onChange={(event) => change(editRow, { studentCategories: event.target.checked
                  ? [...(editRow.studentCategories || []), category]
                  : editRow.studentCategories.filter((code) => code !== category) })} /> {category === 'regular' ? 'Regular' : 'Private'} students</label>
            ))}
          </div>
          <div className={styles.actionRow}>
            {editRow.institutionId && canSetUp && setupAction('offering', 'Add course offering')}
            {editOptions.courseOfferings.length > 0 && canSetUp && setupAction('adoption', 'Adopt scheme')}
            {editRow.schemeId && canEditScheme && setupAction('semester', 'Add semester')}
            {editRow.semesterId && canEditScheme && setupAction('shared', 'Add shared subject')}
            {editRow.semesterId && offering && canSetUp && setupAction('local', 'Add local elective')}
            {editRow.institutionId && isInternal && canSetUp && setupAction('assessment', 'Add assessment type')}
            {!canSetUp && <span className={styles.metaSubtext}>Ask an administrator to add missing catalogue records.</span>}
          </div>
          <div className={styles.actionRow}>
            <label>Copy to selected files <select className={styles.selectInput} value={copyField} onChange={(event) => setCopyField(event.target.value)}>
              {commonFields.map(([field, title]) => <option key={field} value={field}>{title}</option>)}
            </select></label>
            <button type="button" className={styles.smallBtn} disabled={!editRow[copyField]?.length || !chosen.some((row) => editable(row) && row.id !== editRow.id)}
              onClick={() => {
                let applied = 0;
                for (const row of chosen.filter((item) => editable(item) && item.id !== editRow.id)) {
                  if (editOptions[copyField] && !bulkOptions(catalogue, row)[copyField].some((item) => optionValue(item) === editRow[copyField])) continue;
                  if (copyField === 'studentCategories' && selectedOption(bulkOptions(catalogue, row), row, 'categoryId')?.category_code === 'internal_exams') continue;
                  change(row, { [copyField]: editRow[copyField] });
                  applied++;
                }
                setNotice(`Copied to ${applied} compatible selected files.`);
              }}>Apply</button>
            <button type="button" className={styles.smallBtn} onClick={() => setEditingId('')}>Done editing</button>
          </div>
        </fieldset>
      )}
      {editRow && ['offering', 'adoption'].includes(dialog) && <CourseSetupDialog key={dialog} kind={dialog}
        institutionId={editRow.institutionId} programId={editRow.programId}
        existingOfferings={catalogue.offerings} existingAdoptions={catalogue.adoptions}
        onClose={() => setDialog('')} onCreated={catalogueCreated} />}
      {editRow && ['semester', 'shared', 'local', 'assessment'].includes(dialog) && <InlineCatalogueDialog key={dialog} kind={dialog}
        context={{ institutionId: editRow.institutionId, schemeId: editRow.schemeId,
          semester: selectedOption(editOptions, editRow, 'semesterId'), categoryId: editRow.categoryId, offeringId: offering?.id }}
        candidates={dialog === 'semester' ? editOptions.semesterId : dialog === 'assessment' ? editOptions.assessmentTypeId
          : editOptions.subjectValue.filter((item) => item.kind === (dialog === 'shared' ? 'scheme' : 'local'))}
        onClose={() => setDialog('')} onCreated={catalogueCreated} />}
    </section>
  );
}
