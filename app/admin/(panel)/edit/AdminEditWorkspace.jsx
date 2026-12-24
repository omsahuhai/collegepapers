'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { academicPath } from '@/lib/seo/shared.mjs';
import { academicPeriods } from '@/lib/academic-periods.mjs';
import { useRouter } from 'next/navigation';
import CollegeSelector from '@/components/funnel/CollegeSelector';
import CourseSelector from '@/components/funnel/CourseSelector';
import SemesterSelector from '@/components/funnel/SemesterSelector';
import SubjectSelector from '@/components/funnel/SubjectSelector';
import PapersListManager from '../papers/PapersListManager.jsx';
import SinglePaperUploadWizard from '../papers/SinglePaperUploadWizard.jsx';
import InlineCatalogueDialog from '../papers/InlineCatalogueDialog.jsx';
import styles from '@/styles/admin/admin.module.css';

export default function AdminEditWorkspace({
  role,
  scopedInstitutionId,
  level, // 'institutions' | 'institution' | 'offering' | 'semester' | 'subject'
  institutions = [],
  curriculum,
  currentInstitution = null,
  parentUniversity = null,
  currentOffering = null,
  currentSchemeId = null,
  currentSemesterNum = null,
  currentSubject = null,
  paperBootstrap = null,
  initialSubjectPapersList = null,
}) {
  const router = useRouter();
  const isSuperAdmin = role === 'super_admin';
  const canEditInstCurriculum = isSuperAdmin || role === 'institution_admin';

  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  // Adopt Existing Program & Scheme form state (institution level)
  const [showAdoptForm, setShowAdoptForm] = useState(false);
  const [adoptProgId, setAdoptProgId] = useState('');
  const [adoptSchemeId, setAdoptSchemeId] = useState('');
  const [adoptOfferingCode, setAdoptOfferingCode] = useState('');
  const [adoptBatchStart, setAdoptBatchStart] = useState(String(new Date().getFullYear()));
  const [adoptBatchEnd, setAdoptBatchEnd] = useState('');

  // Authoring-only global Program/Scheme quick forms (super_admin only)
  const [showAuthorForm, setShowAuthorForm] = useState(false);
  const [newProgCode, setNewProgCode] = useState('');
  const [newProgName, setNewProgName] = useState('');
  const [newSchemeProgId, setNewSchemeProgId] = useState('');
  const [newSchemeCode, setNewSchemeCode] = useState('');
  const [newSchemeName, setNewSchemeName] = useState('');

  // Offering-level additional batch adoption & local subject
  const [showLocalSubjForm, setShowLocalSubjForm] = useState(false);
  const [inlineSemesterId, setInlineSemesterId] = useState('');

  // Subject-level single paper upload panel
  const [showSingleUpload, setShowSingleUpload] = useState(false);
  const [papersRefreshSignal, setPapersRefreshSignal] = useState(0);

  const programs = curriculum?.programs || [];
  const schemes = curriculum?.schemes || [];
  const offerings = curriculum?.offerings || [];
  const adoptions = curriculum?.adoptions || [];
  const semesters = curriculum?.semesters || [];
  const schemeSubjects = curriculum?.schemeSubjects || [];
  const localSubjects = curriculum?.localSubjects || [];
  const examinationCategories = curriculum?.examinationCategories || [];

  async function postJson(url, payload, successMessage) {
    setBanner(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: 'error', text: json?.error || `Request failed (${res.status}).` });
        return null;
      }
      setBanner({ type: 'success', text: successMessage });
      router.refresh();
      return json;
    } catch {
      setBanner({ type: 'error', text: 'Network error communicating with server.' });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleAdoptExisting(e) {
    e.preventDefault();
    if (!currentInstitution) return;
    if (!adoptProgId || !adoptSchemeId) {
      setBanner({ type: 'error', text: 'Select an existing Program and Scheme to adopt.' });
      return;
    }
    const existingOff = offerings.find(
      (o) =>
        o.institution_id === currentInstitution.id &&
        o.academic_program_id === adoptProgId
    );
    let offeringId = existingOff?.id;
    if (!offeringId) {
      const selectedProg = programs.find((p) => p.id === adoptProgId);
      const selectedScheme = schemes.find((s) => s.id === adoptSchemeId);
      const offRes = await postJson(
        '/api/admin/offerings',
        {
          institution_id: currentInstitution.id,
          academic_program_id: adoptProgId,
          awarding_institution_id: selectedScheme?.authority_institution_id || currentInstitution.id,
          examination_authority_id: currentInstitution.id,
          code: (adoptOfferingCode || selectedProg?.code || 'offering').trim().toLowerCase(),
          display_name: selectedProg?.name || undefined,
        },
        'Offering created.'
      );
      if (!offRes?.offering?.id) return;
      offeringId = offRes.offering.id;
    }

    await postJson(
      '/api/admin/scheme-adoptions',
      {
        institution_course_offering_id: offeringId,
        academic_scheme_id: adoptSchemeId,
        batch_start: Number(adoptBatchStart),
        batch_end: adoptBatchEnd.trim() ? Number(adoptBatchEnd) : null,
        is_current: true,
      },
      'Adopted scheme batch added to institution offering.'
    );
    setShowAdoptForm(false);
  }

  async function handleCreateAuthoredProgram(e) {
    e.preventDefault();
    await postJson(
      '/api/admin/programs',
      {
        code: newProgCode.trim().toLowerCase(),
        name: newProgName.trim(),
      },
      'Program created.'
    );
    setNewProgCode('');
    setNewProgName('');
  }

  async function handleCreateAuthoredScheme(e) {
    e.preventDefault();
    if (!currentInstitution) return;
    await postJson(
      '/api/admin/schemes',
      {
        authority_institution_id: currentInstitution.id,
        academic_program_id: newSchemeProgId,
        code: newSchemeCode.trim().toLowerCase(),
        name: newSchemeName.trim(),
        effective_batch_start: new Date().getFullYear(),
      },
      'Authored scheme created (authoring authority only; does not create an offering).'
    );
    setNewSchemeCode('');
    setNewSchemeName('');
  }

  const bannerBox = banner ? (
    <div
      className={banner.type === 'error' ? styles.alertError : styles.alertSuccess}
      role={banner.type === 'error' ? 'alert' : 'status'}
    >
      <span>{banner.text}</span>
    </div>
  ) : null;

  // LEVEL 0: Institutions Directory
  if (level === 'institutions') {
    const cards = institutions.map((inst) => ({
      id: inst.id,
      code: inst.code,
      name: inst.name,
      logo_url: inst.logo_url,
      district: `${inst.institution_type.replaceAll('_', ' ')}${inst.district ? ` · ${inst.district}` : ''}`,
    }));

    return (
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {bannerBox}
        <h1>Academic workspace</h1>
        <CollegeSelector
          showShell={false}
          kickerOverride="Institutions"
          titleOverride="Choose an institution"
          descriptionOverride="Browse courses, schemes, subjects, and papers by institution."
          colleges={cards}
          hrefBuilder={(inst) => `/admin/edit/${inst.code}`}
          topSlot={
            <div className={styles.actionRow}>
              <Link href="/" target="_blank" className={styles.smallBtn} style={{ textDecoration: 'none' }}>
                View as student ↗
              </Link>
              {isSuperAdmin ? (
                <Link href="/admin/institutions" className={styles.smallBtnPrimary} style={{ textDecoration: 'none' }}>
                  + Add / Manage Institutions
                </Link>
              ) : null}
              <Link href="/admin/papers" className={styles.smallBtn} style={{ textDecoration: 'none' }}>
                All Papers Console
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  // LEVEL 1: Institution Detail (Offerings + Separate Authoring Schemes)
  if (level === 'institution' && currentInstitution) {
    const instOfferings = offerings.filter(
      (o) => o.institution_id === currentInstitution.id
    );
    const authoredSchemes = schemes.filter(
      (s) => s.authority_institution_id === currentInstitution.id
    );
    const courses = instOfferings.map((o) => {
      const prog = programs.find((p) => p.id === o.academic_program_id);
      const offAdoptions = adoptions.filter((a) => a.institution_course_offering_id === o.id);
      return {
        id: o.id,
        code: o.code,
        name: o.display_name || prog?.name || o.code,
        degree_level: `${prog?.degree_level || 'Program'} · ${offAdoptions.length} scheme batch(es) adopted`,
      };
    });

    const compatibleSchemes = adoptProgId
      ? schemes.filter((s) => s.academic_program_id === adoptProgId)
      : schemes;

    const studentPreviewHref =
      currentInstitution.institution_type === 'university'
        ? `/institutions/${currentInstitution.code}/colleges`
        : `/institutions/${currentInstitution.code}`;

    return (
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {bannerBox}
        <h1>Courses</h1>
        <CourseSelector
          showShell={false}
          university={(parentUniversity || currentInstitution).code}
          uniRecord={parentUniversity || currentInstitution}
          collegeRecord={parentUniversity ? currentInstitution : null}
          courses={courses}
          hrefBuilder={(off) => `/admin/edit/${currentInstitution.code}/${off.code}`}
          topSlot={
            <div className={styles.actionRow}>
              <Link href={studentPreviewHref} target="_blank" className={styles.smallBtn} style={{ textDecoration: 'none' }}>
                View as student ↗
              </Link>
              {canEditInstCurriculum ? (
                <button
                  type="button"
                  className={styles.smallBtnPrimary}
                  onClick={() => setShowAdoptForm((v) => !v)}
                >
                  {showAdoptForm ? 'Close Adopt Form' : '+ Adopt Existing Program & Scheme'}
                </button>
              ) : null}
              <Link href="/admin/curriculum" className={styles.smallBtn} style={{ textDecoration: 'none' }}>
                Full Curriculum Matrix
              </Link>
            </div>
          }
        />

        {showAdoptForm && canEditInstCurriculum ? (
          <section className={styles.wizardCard} aria-label="Adopt existing program and scheme">
            <h3 className={styles.panelCardTitle}>
              Adopt Existing Program &amp; Scheme into {currentInstitution.name}
            </h3>
            <p className={styles.panelCardSubtitle}>
              Creates an offering (if needed) and links an existing global scheme batch. Authoring a scheme does not create an offering.
            </p>
            <form onSubmit={handleAdoptExisting} className={styles.formGrid} style={{ marginTop: '0.75rem' }}>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Existing Program *</label>
                <select
                  className={styles.select}
                  value={adoptProgId}
                  onChange={(e) => {
                    setAdoptProgId(e.target.value);
                    setAdoptSchemeId('');
                  }}
                  required
                >
                  <option value="">Select Program...</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Existing Scheme *</label>
                <select
                  className={styles.select}
                  value={adoptSchemeId}
                  onChange={(e) => setAdoptSchemeId(e.target.value)}
                  required
                >
                  <option value="">Select Existing Scheme...</option>
                  {compatibleSchemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Offering URL Code (if new)</label>
                <input
                  className={styles.input}
                  value={adoptOfferingCode}
                  onChange={(e) => setAdoptOfferingCode(e.target.value)}
                  placeholder="e.g. bca"
                />
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Batch Start Year *</label>
                <input
                  type="number"
                  className={styles.input}
                  value={adoptBatchStart}
                  onChange={(e) => setAdoptBatchStart(e.target.value)}
                  required
                />
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Batch End Year (blank = current)</label>
                <input
                  type="number"
                  className={styles.input}
                  value={adoptBatchEnd}
                  onChange={(e) => setAdoptBatchEnd(e.target.value)}
                />
              </div>
              <div className={styles.actionRow} style={{ alignItems: 'end' }}>
                <button type="submit" className={styles.smallBtnPrimary} disabled={busy}>
                  Save Offering Adoption
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {isSuperAdmin ? (
          <section className={styles.panelCard} aria-label="Schemes authored by this institution">
            <div className={styles.panelCardHeader}>
              <div>
                <h3 className={styles.panelCardTitle}>
                  Authored Schemes (Authority Only — Not Offerings)
                </h3>
                <p className={styles.panelCardSubtitle}>
                  {authoredSchemes.length} scheme(s) authored by {currentInstitution.short_name || currentInstitution.code}. Authoring a scheme does NOT display this institution as teaching it unless an offering row exists above.
                </p>
              </div>
              <button
                type="button"
                className={styles.smallBtn}
                onClick={() => setShowAuthorForm((v) => !v)}
              >
                {showAuthorForm ? 'Hide Authoring Forms' : '+ Create Program / Authored Scheme'}
              </button>
            </div>

            {authoredSchemes.length > 0 ? (
              <div className={styles.depList}>
                {authoredSchemes.map((s) => (
                  <span key={s.id} className={styles.depChip}>
                    {s.name} ({s.code}) · Periods: {semesters.filter((sem) => sem.academic_scheme_id === s.id).length}
                  </span>
                ))}
              </div>
            ) : null}

            {showAuthorForm ? (
              <div style={{ display: 'grid', gap: '1rem', marginTop: '1rem' }}>
                <form onSubmit={handleCreateAuthoredProgram} className={styles.formGrid}>
                  <input
                    className={styles.input}
                    placeholder="New Program Code (e.g. bsc)"
                    value={newProgCode}
                    onChange={(e) => setNewProgCode(e.target.value)}
                    required
                  />
                  <input
                    className={styles.input}
                    placeholder="New Program Name"
                    value={newProgName}
                    onChange={(e) => setNewProgName(e.target.value)}
                    required
                  />
                  <button type="submit" className={styles.smallBtn} disabled={busy}>
                    + Create Program
                  </button>
                </form>

                <form onSubmit={handleCreateAuthoredScheme} className={styles.formGrid}>
                  <select
                    className={styles.select}
                    value={newSchemeProgId}
                    onChange={(e) => setNewSchemeProgId(e.target.value)}
                    required
                  >
                    <option value="">Select Program for Scheme...</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </select>
                  <input
                    className={styles.input}
                    placeholder="New Scheme Code (e.g. nep-2025)"
                    value={newSchemeCode}
                    onChange={(e) => setNewSchemeCode(e.target.value)}
                    required
                  />
                  <input
                    className={styles.input}
                    placeholder="New Scheme Name"
                    value={newSchemeName}
                    onChange={(e) => setNewSchemeName(e.target.value)}
                    required
                  />
                  <button type="submit" className={styles.smallBtnPrimary} disabled={busy}>
                    + Create Authored Scheme
                  </button>
                </form>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    );
  }

  const offeringAdoptions = adoptions.filter(a => a.institution_course_offering_id === currentOffering?.id);
  const adoptedPeriods = semesters.filter(sem => offeringAdoptions.some(a => a.academic_scheme_id === sem.academic_scheme_id));
  const periodRoutes = academicPeriods({
    adoptions: offeringAdoptions.map(a => ({ ...a, academic_schemes: schemes.find(s => s.id === a.academic_scheme_id) })),
    subjects: adoptedPeriods.map(semester => ({ semester })),
  });
  // LEVEL 2: Offering -> Academic periods
  if (level === 'offering' && currentInstitution && currentOffering) {
    const offAdoptions = adoptions.filter(
      (a) => a.institution_course_offering_id === currentOffering.id
    );
    const offSchemeIds = new Set(offAdoptions.filter((item) => !currentSchemeId || item.academic_scheme_id === currentSchemeId).map((a) => a.academic_scheme_id));
    const semList = periodRoutes.filter(sem => offSchemeIds.has(sem.schemeId)).map(sem => ({
      ...sem,
      subjectCount: schemeSubjects.filter(s => s.semester_id === sem.id).length +
        localSubjects.filter(s => s.institution_course_offering_id === currentOffering.id && s.semester_id === sem.id).length,
      name: currentSchemeId ? sem.name : `${sem.name} · ${schemes.find(s => s.id === sem.schemeId)?.name || sem.schemeCode}`,
    }));
    const prog = programs.find((p) => p.id === currentOffering.academic_program_id);

    return (
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {bannerBox}
        <h1>Academic periods</h1>
        <section className={styles.panelCard}>
          <h2>Academic schemes</h2>
          <div className={styles.actionRow}>
            {Array.from(new Set(offAdoptions.map((item) => item.academic_scheme_id))).map((schemeId) => {
              const scheme = schemes.find((item) => item.id === schemeId);
              return <Link key={schemeId} href={`?scheme=${encodeURIComponent(schemeId)}`} className={styles.smallBtn} aria-current={currentSchemeId === schemeId ? 'page' : undefined}>{scheme?.name || 'Scheme'}</Link>;
            })}
            {currentSchemeId ? <Link href={`/admin/edit/${currentInstitution.code}/${currentOffering.code}`} className={styles.smallBtn}>All schemes</Link> : null}
          </div>
          {!offAdoptions.length ? <p>No schemes adopted. <Link href="/admin/curriculum">Manage curriculum</Link></p> : null}
        </section>
        <SemesterSelector
          showShell={false}
          university={(parentUniversity || currentInstitution).code}
          uniRecord={parentUniversity || currentInstitution}
          collegeRecord={parentUniversity ? currentInstitution : null}
          courseRecord={{
            id: currentOffering.id,
            code: currentOffering.code,
            name: currentOffering.display_name || prog?.name || currentOffering.code,
          }}
          semesters={semList}
          hrefBuilder={(sem) =>
            `/admin/edit/${currentInstitution.code}/${currentOffering.code}/${sem.semester_number}?scheme=${encodeURIComponent(sem.schemeId)}`
          }
          topSlot={
            <div className={styles.actionRow}>
              <Link
                href={`/institutions/${currentInstitution.code}/${currentOffering.code}`}
                target="_blank"
                className={styles.smallBtn}
                style={{ textDecoration: 'none' }}
              >
                View as student ↗
              </Link>
              <Link href="/admin/curriculum" className={styles.smallBtn} style={{ textDecoration: 'none' }}>
                Manage Batches &amp; Assessment Types
              </Link>
            </div>
          }
          bottomSlot={
            <div className={styles.depList} style={{ marginTop: '1.25rem' }}>
              {offAdoptions.map((a) => {
                const sch = schemes.find((s) => s.id === a.academic_scheme_id);
                return (
                  <span key={a.id} className={styles.depChip}>
                    Batch {a.batch_start}–{a.batch_end || 'Current'} · {sch?.name || sch?.code || 'Scheme'}
                  </span>
                );
              })}
            </div>
          }
        />
      </div>
    );
  }

  // LEVEL 3: Semester -> Subjects
  if (level === 'semester' && currentInstitution && currentOffering && currentSemesterNum != null) {
    const offAdoptions = adoptions.filter(
      (a) => a.institution_course_offering_id === currentOffering.id
    );
    const offSchemeIds = new Set(offAdoptions.filter((item) => !currentSchemeId || item.academic_scheme_id === currentSchemeId).map((a) => a.academic_scheme_id));
    const semIds = new Set(
      semesters
        .filter(
          (s) =>
            offSchemeIds.has(s.academic_scheme_id) &&
            Number(s.semester_number) === Number(currentSemesterNum)
        )
        .map((s) => s.id)
    );

    const selectedPeriod = periodRoutes.find(period => semIds.has(period.id));
    const subjects = [
      ...schemeSubjects
        .filter((s) => semIds.has(s.semester_id))
        .map((s) => ({ ...s, is_local: false })),
      ...localSubjects
        .filter(
          (s) =>
            s.institution_course_offering_id === currentOffering.id &&
            semIds.has(s.semester_id)
        )
        .map((s) => ({ ...s, is_local: true })),
    ];

    const prog = programs.find((p) => p.id === currentOffering.academic_program_id);

    return (
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {bannerBox}
        <h1>Subjects</h1>
        <SubjectSelector
          showShell={false}
          university={(parentUniversity || currentInstitution).code}
          uniRecord={parentUniversity || currentInstitution}
          collegeRecord={parentUniversity ? currentInstitution : null}
          courseRecord={{
            id: currentOffering.id,
            code: currentOffering.code,
            name: currentOffering.display_name || prog?.name || currentOffering.code,
          }}
          selectedSemester={selectedPeriod?.name || `Semester ${currentSemesterNum}`}
          semesterNumber={Number(currentSemesterNum)}
          subjects={subjects}
          hrefBuilder={(sub) =>
            `/admin/edit/${currentInstitution.code}/${currentOffering.code}/${currentSemesterNum}/${encodeURIComponent(sub.subject_code)}?scheme=${encodeURIComponent(semesters.find((item) => item.id === sub.semester_id)?.academic_scheme_id || '')}&subject=${encodeURIComponent(sub.id)}`
          }
          topSlot={
            <div className={styles.actionRow}>
              <Link
                href={selectedPeriod ? academicPath(currentInstitution.code, currentOffering.code, selectedPeriod) : academicPath(currentInstitution.code, currentOffering.code)}
                target="_blank"
                className={styles.smallBtn}
                style={{ textDecoration: 'none' }}
              >
                View as student ↗
              </Link>
              {canEditInstCurriculum ? (
                <button
                  type="button"
                  className={styles.smallBtnPrimary}
                  onClick={() => setShowLocalSubjForm((v) => !v)}
                >
                  {showLocalSubjForm ? 'Close Local Elective' : '+ Add Local Elective'}
                </button>
              ) : null}
            </div>
          }
        />

        {showLocalSubjForm && canEditInstCurriculum ? (
          <section className={styles.wizardCard}>
            <label htmlFor="local-subject-semester">Choose the shared scheme for this elective</label>
            <select id="local-subject-semester" className={styles.selectInput} value={inlineSemesterId} onChange={(event) => setInlineSemesterId(event.target.value)}>
              <option value="">Choose scheme</option>
              {semesters.filter((semester) => semIds.has(semester.id)).map((semester) => {
                const scheme = schemes.find((item) => item.id === semester.academic_scheme_id);
                return <option key={semester.id} value={semester.id}>{scheme?.name || 'Academic scheme'} · {semester.name}</option>;
              })}
            </select>
            {inlineSemesterId ? <InlineCatalogueDialog
              kind="local"
              context={{ offeringId: currentOffering.id, semester: semesters.find((item) => item.id === inlineSemesterId) }}
              candidates={localSubjects.filter((item) => item.institution_course_offering_id === currentOffering.id && item.semester_id === inlineSemesterId)}
              onClose={() => { setShowLocalSubjForm(false); setInlineSemesterId(''); }}
              onCreated={() => { setShowLocalSubjForm(false); setInlineSemesterId(''); router.refresh(); }}
            /> : null}
          </section>
        ) : null}
      </div>
    );
  }

  // LEVEL 4: Subject -> Papers + Inline Upload
  if (
    level === 'subject' &&
    currentInstitution &&
    currentOffering &&
    currentSemesterNum != null &&
    currentSubject &&
    paperBootstrap
  ) {
    const period = periodRoutes.find(item => item.id === currentSubject.semester_id);
    const studentSubjectUrl = period
      ? academicPath(currentInstitution.code, currentOffering.code, period, currentSubject)
      : academicPath(currentInstitution.code, currentOffering.code);

    return (
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        {bannerBox}
        <section className={styles.heroCard}>
          <div className={styles.heroTop}>
            <div>
              <h1 className={styles.heroTitle}>
                {currentSubject.subject_name} ({currentSubject.subject_code})
              </h1>
            </div>
            <div className={styles.actionRow}>
              <Link
                href={studentSubjectUrl}
                target="_blank"
                className={styles.smallBtn}
                style={{ textDecoration: 'none' }}
              >
                View as student ↗
              </Link>
              <button
                type="button"
                className={showSingleUpload ? styles.smallBtnPrimary : styles.smallBtn}
                onClick={() => setShowSingleUpload((prev) => !prev)}
              >
                + Upload Single Paper
              </button>
            </div>
          </div>
          <p className={styles.heroDesc}>
            Showing papers for <strong>{currentInstitution.name}</strong> · {currentOffering.display_name || currentOffering.code} · {period?.name}.
          </p>
        </section>

        {showSingleUpload ? (
          <SinglePaperUploadWizard
            role={role}
            scopedInstitutionId={scopedInstitutionId}
            initialContext={{
              institutionId: currentInstitution.id,
              programId: currentOffering.academic_program_id,
              schemeId: semesters.find((item) => item.id === currentSubject.semester_id)?.academic_scheme_id,
              semesterId: currentSubject.semester_id,
              subjectValue: `${currentSubject.institution_course_offering_id ? 'local' : 'scheme'}:${currentSubject.id}`,
            }}
            institutions={paperBootstrap.scopedInstitutions}
            programs={paperBootstrap.programs}
            schemes={paperBootstrap.schemes}
            semesters={paperBootstrap.semesters}
            schemeSubjects={paperBootstrap.schemeSubjects}
            localSubjects={paperBootstrap.localSubjects}
            offerings={paperBootstrap.offerings}
            adoptions={paperBootstrap.adoptions}
            examinationCategories={examinationCategories}
            assessmentTypes={paperBootstrap.assessmentTypes}
            onPaperCreated={() => setPapersRefreshSignal((s) => s + 1)}
          />
        ) : null}

        <PapersListManager
          role={role}
          scopedInstitutionId={scopedInstitutionId}
          institutions={paperBootstrap.scopedInstitutions}
          allActiveInstitutions={paperBootstrap.allActiveInstitutions}
          programs={paperBootstrap.programs}
          schemes={paperBootstrap.schemes}
          semesters={paperBootstrap.semesters}
          schemeSubjects={paperBootstrap.schemeSubjects}
          localSubjects={paperBootstrap.localSubjects}
          examinationCategories={examinationCategories}
          initialList={initialSubjectPapersList || paperBootstrap.initialList}
          refreshSignal={papersRefreshSignal}
          initialInstitutionId={currentInstitution.id}
          initialSubjectId={currentSubject.id}
        />
      </div>
    );
  }

  return null;
}
