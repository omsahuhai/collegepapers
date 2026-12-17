'use client';

import React, { useEffect, useRef, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';

export default function CourseSetupDialog({ kind, institutionId, programId, existingOfferings, existingAdoptions, onClose, onCreated }) {
  const ref = useRef(null);
  const lock = useRef(false);
  const [programs, setPrograms] = useState([]);
  const [schemes, setSchemes] = useState([]);
  const [schemeSemesters, setSchemeSemesters] = useState([]);
  const [schemeSubjects, setSchemeSubjects] = useState([]);
  const [institutions, setInstitutions] = useState([]);
  const [selectedProgram, setSelectedProgram] = useState(programId || '');
  const [selectedScheme, setSelectedScheme] = useState('');
  const [selectedOffering, setSelectedOffering] = useState('');
  const [awarding, setAwarding] = useState('');
  const [examAuthority, setExamAuthority] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [current, setCurrent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    let active = true;
    Promise.all([
      fetch('/api/admin/programs').then((r) => { if (!r.ok) throw new Error(); return r.json(); }),
      fetch('/api/admin/schemes').then((r) => { if (!r.ok) throw new Error(); return r.json(); }),
      fetch('/api/admin/institutions').then((r) => { if (!r.ok) throw new Error(); return r.json(); }),
    ]).then(([p, s, i]) => {
      if (!active) return;
      setPrograms(p.programs || []);
      setSchemes(s.schemes || []);
      setSchemeSemesters(s.semesters || []);
      setSchemeSubjects(s.schemeSubjects || []);
      const knownInstitutions = new Map((i.institutions || []).map((item) => [item.id, item]));
      for (const scheme of s.schemes || []) {
        if (scheme.authority?.id) knownInstitutions.set(scheme.authority.id, scheme.authority);
      }
      setInstitutions([...knownInstitutions.values()]);
      setLoading(false);
    }).catch(() => { if (active) { setError('Could not load catalogue choices. Close and try again.'); setLoadFailed(true); setLoading(false); } });
    return () => { active = false; dialog?.close(); };
  }, []);

  const isInstitution = kind === 'institution';
  const isProgram = kind === 'program';
  const isOffering = kind === 'offering';
  const title = isInstitution ? 'Add institution' : isProgram ? 'Add course' : isOffering ? 'Add course to institution' : 'Adopt existing scheme';
  const offerings = existingOfferings.filter((item) => item.institution_id === institutionId && item.academic_program_id === selectedProgram);
  const availableSchemes = schemes.filter((item) => item.academic_program_id === selectedProgram && item.is_active !== false);
  const duplicate = isInstitution ? institutions.find((item) => item.code.toLowerCase() === code.trim().toLowerCase())
    : isProgram ? programs.find((item) => item.code.toLowerCase() === code.trim().toLowerCase())
      : isOffering ? existingOfferings.find((item) => item.institution_id === institutionId && item.code.toLowerCase() === code.trim().toLowerCase()) : null;

  async function submit(event) {
    event.preventDefault();
    if (lock.current || duplicate || unknown) return;
    lock.current = true;
    setBusy(true);
    setError('');
    const path = isInstitution ? 'institutions' : isProgram ? 'programs' : isOffering ? 'offerings' : 'scheme-adoptions';
    const body = isInstitution ? { code: code.trim(), name: name.trim(), institution_type: type }
      : isProgram ? { code: code.trim(), name: name.trim() }
        : isOffering ? { institution_id: institutionId, academic_program_id: selectedProgram, awarding_institution_id: awarding, examination_authority_id: examAuthority, code: code.trim(), display_name: name.trim() || null }
          : { institution_course_offering_id: selectedOffering, academic_scheme_id: selectedScheme, batch_start: Number(start), batch_end: end ? Number(end) : null, is_current: current };
    try {
      const response = await fetch('/api/admin/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.data?.id) { setError(json.error || 'Unable to save.'); return; }
      onCreated(json.data, { selectedProgram, selectedScheme, schemes, programs, schemeSemesters, schemeSubjects });
    } catch {
      setUnknown(true);
      setError('The result could not be confirmed. Close and refresh the catalogue before trying again.');
    } finally { lock.current = false; setBusy(false); }
  }

  return (
    <dialog className={styles.catalogueDialog} ref={ref} aria-labelledby="setup-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={submit} className={styles.formGrid}>
        <h2 id="setup-title">{title}</h2>
        {loading ? <p>Loading choices…</p> : null}
        {isInstitution || isProgram || isOffering ? <>
          <label>Code<input className={styles.input} required value={code} onChange={(event) => setCode(event.target.value)} /></label>
          <label>Name<input className={styles.input} required={!isOffering} value={name} onChange={(event) => setName(event.target.value)} /></label>
        </> : null}
        {isInstitution ? <label>Institution type<select className={styles.selectInput} required value={type} onChange={(event) => setType(event.target.value)}><option value="">Choose type</option><option value="university">University</option><option value="affiliated_college">Affiliated college</option><option value="autonomous_college">Autonomous college</option></select></label> : null}
        {isOffering || kind === 'adoption' ? <label>Course<select className={styles.selectInput} required value={selectedProgram} onChange={(event) => setSelectedProgram(event.target.value)}><option value="">Choose course</option>{programs.filter((item) => item.is_active !== false).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}</select></label> : null}
        {isOffering ? <>
          <label>Awarding institution<select className={styles.selectInput} required value={awarding} onChange={(event) => setAwarding(event.target.value)}><option value="">Choose institution</option>{institutions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Examination authority<select className={styles.selectInput} required value={examAuthority} onChange={(event) => setExamAuthority(event.target.value)}><option value="">Choose institution</option>{institutions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </> : null}
        {kind === 'adoption' ? <>
          <label>Course offering<select className={styles.selectInput} required value={selectedOffering} onChange={(event) => setSelectedOffering(event.target.value)}><option value="">Choose offering</option>{offerings.map((item) => <option key={item.id} value={item.id}>{item.display_name || item.code}</option>)}</select></label>
          {selectedOffering ? <div><strong>Existing admission ranges</strong>{existingAdoptions.filter((item) => item.institution_course_offering_id === selectedOffering).length ? <ul>{existingAdoptions.filter((item) => item.institution_course_offering_id === selectedOffering).map((item) => <li key={item.id}>{item.scheme?.name || schemes.find((scheme) => scheme.id === item.academic_scheme_id)?.name || 'Scheme'} · {item.batch_start}–{item.batch_end || 'present'}</li>)}</ul> : <p>No schemes adopted yet.</p>}</div> : null}
          <label>Scheme<select className={styles.selectInput} required value={selectedScheme} onChange={(event) => setSelectedScheme(event.target.value)}><option value="">Choose scheme</option>{availableSchemes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.authority?.name || item.code}</option>)}</select></label>
          <label>First admission year<input className={styles.input} required type="number" min="1900" max="2200" value={start} onChange={(event) => setStart(event.target.value)} /></label>
          <label>Last admission year, if applicable<input className={styles.input} type="number" min="1900" max="2200" value={end} onChange={(event) => setEnd(event.target.value)} /></label>
          <label><input type="checkbox" checked={current} onChange={(event) => setCurrent(event.target.checked)} /> Current scheme for new admissions</label>
          <p>Use the actual admission-year range. Existing ranges must not overlap.</p>
        </> : null}
        {duplicate ? <p role="alert">This code already exists. {duplicate.is_active === false ? 'Ask an administrator to review the inactive record.' : <button type="button" className={styles.smallBtn} onClick={() => onCreated(duplicate, { selectedProgram, selectedScheme, schemes, programs, schemeSemesters, schemeSubjects })}>Use existing {duplicate.name || duplicate.display_name || duplicate.code}</button>}</p> : null}
        {error ? <p className={styles.alertError} role="alert">{error}</p> : null}
        <div className={styles.actionRow}><button type="button" onClick={onClose} className={styles.secondaryBtn} disabled={busy}>Cancel</button><button type="submit" className={styles.primaryBtn} disabled={loading || loadFailed || busy || unknown || duplicate}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </dialog>
  );
}
