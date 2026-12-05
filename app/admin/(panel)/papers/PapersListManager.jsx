'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import styles from '../../../../styles/admin/admin.module.css';

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
}

function resolveAiStatusSummary(paper) {
  if (paper.paper_intelligence?.status) {
    return {
      label: `AI: ${paper.paper_intelligence.status}`,
      badgeClass:
        paper.paper_intelligence.status === 'completed'
          ? styles.statusActive
          : paper.paper_intelligence.status === 'failed'
            ? styles.statusRevoked
            : styles.roleBadgeSuper,
    };
  }
  if (paper.latest_ai_job?.status) {
    return {
      label: `Job: ${paper.latest_ai_job.status}`,
      badgeClass:
        paper.latest_ai_job.status === 'dead_letter' || paper.latest_ai_job.status === 'failed'
          ? styles.statusRevoked
          : paper.latest_ai_job.status === 'cancelled'
            ? styles.roleBadgeEditor
            : styles.roleBadgeSuper,
    };
  }
  return {
    label: 'AI: Not queued',
    badgeClass: styles.roleBadgeEditor,
  };
}

export default function PapersListManager({
  role,
  scopedInstitutionId,
  institutions = [],
  allActiveInstitutions = [],
  programs = [],
  schemes = [],
  semesters = [],
  schemeSubjects = [],
  localSubjects = [],
  examinationCategories = [],
  initialList,
  refreshSignal = 0,
  initialInstitutionId = '',
  initialSubjectId = '',
}) {
  const [papers, setPapers] = useState(initialList?.papers || []);
  const [total, setTotal] = useState(initialList?.total || 0);
  const [limit] = useState(25);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);

  // Filter state
  const [q, setQ] = useState('');
  const [institutionId, setInstitutionId] = useState(initialInstitutionId || '');
  const [programId, setProgramId] = useState('');
  const [schemeId, setSchemeId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [subjectId, setSubjectId] = useState(initialSubjectId || '');
  const [examCategory, setExamCategory] = useState('');
  const [examYear, setExamYear] = useState('');
  const [publishStatus, setPublishStatus] = useState(''); // '' | 'true' | 'false'
  const [studentCategory, setStudentCategory] = useState(''); // '' | 'regular' | 'private'

  const [banner, setBanner] = useState(null); // { type: 'success'|'error', text: string }
  const [busyPaperId, setBusyPaperId] = useState(null);

  // Active drawer/modal states
  const [metadataPaper, setMetadataPaper] = useState(null);
  const [eligibilityPaper, setEligibilityPaper] = useState(null);
  const [eligibilitySelection, setEligibilitySelection] = useState(['regular']);
  const [visibilityPaper, setVisibilityPaper] = useState(null);
  const [visTargetInstId, setVisTargetInstId] = useState('');
  const [visDecision, setVisDecision] = useState('include');
  const [visReason, setVisReason] = useState('');
  const [deleteConfirmPaper, setDeleteConfirmPaper] = useState(null);

  const filteredSchemes = useMemo(() => {
    if (!programId) return schemes;
    return schemes.filter((s) => s.academic_program_id === programId);
  }, [schemes, programId]);

  const filteredSemesters = useMemo(() => {
    if (!schemeId) return semesters;
    return semesters.filter((sem) => sem.academic_scheme_id === schemeId);
  }, [semesters, schemeId]);

  const subjectFilterOptions = useMemo(() => {
    const schemeOpts = schemeSubjects
      .filter((s) => (!schemeId || s.academic_scheme_id === schemeId) && (!semesterId || s.semester_id === semesterId))
      .map((s) => ({
        id: s.id,
        label: `${s.subject_name} (${s.subject_code}) [Scheme]`,
      }));
    const localOpts = localSubjects
      .filter((ls) => !semesterId || ls.semester_id === semesterId)
      .map((ls) => ({
        id: ls.id,
        label: `${ls.subject_name} (${ls.subject_code}) [Local]`,
      }));
    return [...schemeOpts, ...localOpts];
  }, [schemeSubjects, localSubjects, schemeId, semesterId]);

  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const years = new Set();
    for (let y = current + 1; y >= current - 12; y--) {
      years.add(y);
    }
    for (const p of papers) {
      if (p.examination_year) years.add(Number(p.examination_year));
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [papers]);

  async function fetchPapers(nextOffset = offset) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      params.set('offset', String(nextOffset));
      if (q.trim()) params.set('q', q.trim());
      if (role === 'super_admin' && institutionId) params.set('institution_id', institutionId);
      if (programId) params.set('program_id', programId);
      if (schemeId) params.set('scheme_id', schemeId);
      if (semesterId) params.set('semester_id', semesterId);
      if (subjectId) params.set('subject_id', subjectId);
      if (examCategory) params.set('examination_category', examCategory);
      if (examYear) params.set('examination_year', examYear);
      if (publishStatus) params.set('is_published', publishStatus);
      if (studentCategory) params.set('student_category', studentCategory);

      const res = await fetch(`/api/papers/admin/list?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Failed loading papers list.' });
        return;
      }
      setPapers(json.papers || []);
      setTotal(json.total || 0);
      setOffset(json.offset || 0);
    } catch {
      setBanner({ type: 'error', text: 'Network error loading papers list.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchPapers(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    refreshSignal,
    institutionId,
    programId,
    schemeId,
    semesterId,
    subjectId,
    examCategory,
    examYear,
    publishStatus,
    studentCategory,
  ]);

  function handleResetFilters() {
    setQ('');
    setInstitutionId('');
    setProgramId('');
    setSchemeId('');
    setSemesterId('');
    setSubjectId('');
    setExamCategory('');
    setExamYear('');
    setPublishStatus('');
    setStudentCategory('');
    setOffset(0);
  }

  async function handlePublishToggle(paper) {
    setBanner(null);
    setBusyPaperId(paper.id);
    const endpoint = paper.is_published ? '/api/papers/unpublish' : '/api/papers/publish';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper_id: paper.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Action failed.' });
        return;
      }

      if (paper.is_published) {
        const cancelled = json.ai_job_cancellation?.cancelled_count || 0;
        setBanner({
          type: 'success',
          text: `Unpublished '${paper.original_filename}'.${
            cancelled > 0
              ? ` Cancelled ${cancelled} active AI processing job(s).`
              : ''
          }`,
        });
      } else {
        const aiStatus = json.ai_job?.enqueued
          ? 'AI extraction job queued automatically.'
          : json.ai_job?.status === 'already_completed'
            ? 'AI intelligence already exists for this checksum.'
            : 'Publish complete.';
        setBanner({
          type: 'success',
          text: `Published '${paper.original_filename}'. ${aiStatus}`,
        });
      }
      await fetchPapers(offset);
    } catch {
      setBanner({ type: 'error', text: 'Network error toggling publish state.' });
    } finally {
      setBusyPaperId(null);
    }
  }

  function openEligibilityModal(paper) {
    const existing = (paper.student_categories || []).map((c) => c.student_category);
    setEligibilitySelection(existing.length > 0 ? existing : ['regular']);
    setEligibilityPaper(paper);
    setBanner(null);
  }

  async function handleSaveEligibility(e) {
    e.preventDefault();
    if (!eligibilityPaper) return;
    setBusyPaperId(eligibilityPaper.id);
    setBanner(null);
    try {
      const res = await fetch('/api/papers/eligibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paper_id: eligibilityPaper.id,
          student_categories: eligibilitySelection,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Failed updating eligibility.' });
        return;
      }
      setBanner({
        type: 'success',
        text: `Updated eligibility for '${eligibilityPaper.original_filename}' to: ${json.student_categories.join(', ')}.`,
      });
      setEligibilityPaper(null);
      await fetchPapers(offset);
    } catch {
      setBanner({ type: 'error', text: 'Network error updating eligibility.' });
    } finally {
      setBusyPaperId(null);
    }
  }

  function openVisibilityModal(paper) {
    setVisibilityPaper(paper);
    const isInternal = paper.examination_category?.category_code === 'internal_exams';
    setVisTargetInstId(
      isInternal
        ? paper.conducting_institution_id
        : allActiveInstitutions[0]?.id || paper.conducting_institution_id
    );
    setVisDecision('include');
    setVisReason('');
    setBanner(null);
  }

  async function handleSaveVisibility(e) {
    e.preventDefault();
    if (!visibilityPaper) return;
    setBusyPaperId(visibilityPaper.id);
    setBanner(null);
    try {
      const res = await fetch('/api/papers/visibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paper_id: visibilityPaper.id,
          institution_id: visTargetInstId,
          decision: visDecision,
          reason: visReason,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Failed setting visibility override.' });
        return;
      }
      setBanner({
        type: 'success',
        text: `Saved '${visDecision}' visibility override on '${visibilityPaper.original_filename}'.`,
      });
      setVisReason('');
      await fetchPapers(offset);
      // Keep modal synced with latest paper state
      setVisibilityPaper((prev) =>
        prev
          ? {
              ...prev,
              visibility_overrides: [
                ...(prev.visibility_overrides || []).filter(
                  (v) => v.institution_id !== visTargetInstId || v.source !== 'manual'
                ),
                {
                  ...json.visibility,
                  institution:
                    allActiveInstitutions.find((i) => i.id === visTargetInstId) || null,
                },
              ],
            }
          : null
      );
    } catch {
      setBanner({ type: 'error', text: 'Network error setting visibility override.' });
    } finally {
      setBusyPaperId(null);
    }
  }

  async function handleRemoveVisibilityOverride(paperId, targetInstitutionId) {
    setBusyPaperId(paperId);
    setBanner(null);
    try {
      const res = await fetch('/api/papers/visibility', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paper_id: paperId,
          institution_id: targetInstitutionId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Failed removing override.' });
        return;
      }
      setBanner({ type: 'success', text: 'Manual visibility override removed.' });
      setVisibilityPaper((prev) =>
        prev
          ? {
              ...prev,
              visibility_overrides: (prev.visibility_overrides || []).filter(
                (v) => !(v.institution_id === targetInstitutionId && v.source === 'manual')
              ),
            }
          : null
      );
      await fetchPapers(offset);
    } catch {
      setBanner({ type: 'error', text: 'Network error removing override.' });
    } finally {
      setBusyPaperId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteConfirmPaper) return;
    setBusyPaperId(deleteConfirmPaper.id);
    setBanner(null);
    try {
      const res = await fetch('/api/papers/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper_id: deleteConfirmPaper.id, confirm: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Delete failed.' });
        return;
      }
      setBanner({
        type: 'success',
        text: `Deleted unprocessed paper '${deleteConfirmPaper.original_filename}' from database and storage.`,
      });
      setDeleteConfirmPaper(null);
      await fetchPapers(offset);
    } catch {
      setBanner({ type: 'error', text: 'Network error deleting paper.' });
    } finally {
      setBusyPaperId(null);
    }
  }

  const isVisibilityInternal =
    visibilityPaper?.examination_category?.category_code === 'internal_exams';
  const isSelfExcludeWarning =
    visibilityPaper &&
    visDecision === 'exclude' &&
    visTargetInstId === visibilityPaper.conducting_institution_id;

  return (
    <div style={{ display: 'grid', gap: '1.15rem' }}>
      {banner ? (
        <div
          className={banner.type === 'error' ? styles.alertError : styles.alertSuccess}
          role={banner.type === 'error' ? 'alert' : 'status'}
        >
          <span>{banner.text}</span>
        </div>
      ) : null}

      <section className={styles.panelCard} aria-label="Filter and search papers">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Papers Console</h2>
            <p className={styles.panelCardSubtitle}>
              {role === 'super_admin'
                ? 'Search, filter, publish, manage D1a visibility overrides, and safely delete unprocessed drafts across all institutions.'
                : 'Manage question papers conducted by your assigned institution.'}
            </p>
          </div>
          <div className={styles.actionRow}>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleResetFilters}
            >
              Reset Filters
            </button>
            <button
              type="button"
              className={styles.smallBtnPrimary}
              onClick={() => fetchPapers(0)}
              disabled={loading}
            >
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchPapers(0);
          }}
          className={styles.filterToolbar}
        >
          <div className={styles.filterGroup} style={{ flex: 1 }}>
            <input
              type="search"
              className={styles.searchInput}
              style={{ flex: 1, minWidth: '240px' }}
              aria-label="Search papers"
              placeholder="Search filename, session, title, subject code/name, or institution..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button type="submit" className={styles.smallBtnPrimary} disabled={loading}>
              Search
            </button>
          </div>
        </form>

        <div className={styles.formGrid}>
          {role === 'super_admin' ? (
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="filter-inst">
                Institution
              </label>
              <select
                id="filter-inst"
                className={styles.compactSelect}
                value={institutionId}
                onChange={(e) => setInstitutionId(e.target.value)}
              >
                <option value="">All Institutions</option>
                {institutions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.code})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className={styles.fieldGroup}>
              <span className={styles.label}>Institution Scope</span>
              <span className={styles.scopePill}>
                {institutions.find((i) => i.id === scopedInstitutionId)?.name || 'Own Institution'}
              </span>
            </div>
          )}

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-program">
              Program
            </label>
            <select
              id="filter-program"
              className={styles.compactSelect}
              value={programId}
              onChange={(e) => {
                setProgramId(e.target.value);
                setSchemeId('');
                setSemesterId('');
                setSubjectId('');
              }}
            >
              <option value="">All Programs</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-scheme">
              Scheme
            </label>
            <select
              id="filter-scheme"
              className={styles.compactSelect}
              value={schemeId}
              onChange={(e) => {
                setSchemeId(e.target.value);
                setSemesterId('');
                setSubjectId('');
              }}
            >
              <option value="">All Schemes</option>
              {filteredSchemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-semester">
              Semester
            </label>
            <select
              id="filter-semester"
              className={styles.compactSelect}
              value={semesterId}
              onChange={(e) => {
                setSemesterId(e.target.value);
                setSubjectId('');
              }}
            >
              <option value="">All Semesters</option>
              {filteredSemesters.map((sem) => (
                <option key={sem.id} value={sem.id}>
                  {sem.name} (Sem {sem.semester_number})
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-subject">
              Subject
            </label>
            <select
              id="filter-subject"
              className={styles.compactSelect}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">All Subjects</option>
              {subjectFilterOptions.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-category">
              Exam Category
            </label>
            <select
              id="filter-category"
              className={styles.compactSelect}
              value={examCategory}
              onChange={(e) => setExamCategory(e.target.value)}
            >
              <option value="">All Categories</option>
              {examinationCategories.map((cat) => (
                <option key={cat.id} value={cat.category_code}>
                  {cat.display_name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-year">
              Year
            </label>
            <select
              id="filter-year"
              className={styles.compactSelect}
              value={examYear}
              onChange={(e) => setExamYear(e.target.value)}
            >
              <option value="">All Years</option>
              {yearOptions.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-status">
              Publish Status
            </label>
            <select
              id="filter-status"
              className={styles.compactSelect}
              value={publishStatus}
              onChange={(e) => setPublishStatus(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="true">Published</option>
              <option value="false">Unpublished / Draft</option>
            </select>
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="filter-eligibility">
              Eligibility
            </label>
            <select
              id="filter-eligibility"
              className={styles.compactSelect}
              value={studentCategory}
              onChange={(e) => setStudentCategory(e.target.value)}
            >
              <option value="">All Eligibility</option>
              <option value="regular">Regular</option>
              <option value="private">Private</option>
            </select>
          </div>
        </div>
      </section>

      {metadataPaper ? (
        <section className={styles.wizardCard} aria-label="Paper metadata details">
          <div className={styles.panelCardHeader}>
            <div>
              <h3 className={styles.panelCardTitle}>
                Paper Metadata · {metadataPaper.original_filename}
              </h3>
              <p className={styles.panelCardSubtitle}>ID: {metadataPaper.id}</p>
            </div>
            <div className={styles.actionRow}>
              <a
                href={`/api/admin/papers/${metadataPaper.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
                style={{ textDecoration: 'none' }}
              >
                View PDF ↗
              </a>
              <button
                type="button"
                className={styles.smallBtn}
                onClick={() => setMetadataPaper(null)}
              >
                Close
              </button>
            </div>
          </div>
          <div className={styles.profileGrid}>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Institution</span>
              <span className={styles.profileValue}>
                {metadataPaper.institution?.name} ({metadataPaper.institution?.code})
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Academic Context</span>
              <span className={styles.profileValue}>
                {metadataPaper.program?.code} · {metadataPaper.scheme?.code} · Sem{' '}
                {metadataPaper.semester?.semester_number}
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Subject</span>
              <span className={styles.profileValue}>
                {metadataPaper.scheme_subject
                  ? `${metadataPaper.scheme_subject.subject_name} (${metadataPaper.scheme_subject.subject_code})`
                  : `${metadataPaper.offering_local_subject?.subject_name} (${metadataPaper.offering_local_subject?.subject_code}) [Local]`}
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Session &amp; Year</span>
              <span className={styles.profileValue}>
                {metadataPaper.examination_session} ({metadataPaper.examination_year})
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>Storage Path</span>
              <span className={styles.profileValue}>
                <code>{metadataPaper.storage_path}</code>
              </span>
            </div>
            <div className={styles.profileItem}>
              <span className={styles.profileLabel}>SHA-256 &amp; Size</span>
              <span className={styles.profileValue}>
                {formatBytes(metadataPaper.file_size_bytes)} ·{' '}
                <code>{metadataPaper.checksum_sha256?.slice(0, 16) || 'unfinalized'}…</code>
              </span>
            </div>
          </div>
        </section>
      ) : null}

      {eligibilityPaper ? (
        <section className={styles.wizardCard} aria-label="Edit student eligibility">
          <div className={styles.panelCardHeader}>
            <div>
              <h3 className={styles.panelCardTitle}>
                Edit Student Eligibility · {eligibilityPaper.original_filename}
              </h3>
              <p className={styles.panelCardSubtitle}>
                {eligibilityPaper.examination_category?.display_name} ·{' '}
                {eligibilityPaper.examination_session}
              </p>
            </div>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => setEligibilityPaper(null)}
            >
              Cancel
            </button>
          </div>
          <form onSubmit={handleSaveEligibility} style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={eligibilitySelection.includes('regular')}
                  onChange={() =>
                    setEligibilitySelection((prev) =>
                      prev.includes('regular')
                        ? prev.length > 1
                          ? prev.filter((x) => x !== 'regular')
                          : prev
                        : [...prev, 'regular']
                    )
                  }
                />
                <span>Regular</span>
              </label>
              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  disabled={
                    eligibilityPaper.examination_category?.category_code === 'internal_exams'
                  }
                  checked={
                    eligibilityPaper.examination_category?.category_code !== 'internal_exams' &&
                    eligibilitySelection.includes('private')
                  }
                  onChange={() =>
                    setEligibilitySelection((prev) =>
                      prev.includes('private')
                        ? prev.length > 1
                          ? prev.filter((x) => x !== 'private')
                          : prev
                        : [...prev, 'private']
                    )
                  }
                />
                <span>
                  Private{' '}
                  {eligibilityPaper.examination_category?.category_code === 'internal_exams'
                    ? '(Locked Regular-only by Decision D5)'
                    : ''}
                </span>
              </label>
            </div>
            <div className={styles.actionRow}>
              <button
                type="submit"
                className={styles.smallBtnPrimary}
                disabled={busyPaperId === eligibilityPaper.id}
              >
                Save Eligibility
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {visibilityPaper ? (
        <section className={styles.wizardCard} aria-label="Manage visibility overrides">
          <div className={styles.panelCardHeader}>
            <div>
              <h3 className={styles.panelCardTitle}>
                Visibility Overrides · {visibilityPaper.original_filename}
              </h3>
              <p className={styles.panelCardSubtitle}>
                Conducted by {visibilityPaper.institution?.name} ·{' '}
                {visibilityPaper.examination_category?.display_name}
              </p>
            </div>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => setVisibilityPaper(null)}
            >
              Close
            </button>
          </div>

          {isVisibilityInternal ? (
            <div className={styles.warningBanner}>
              <div className={styles.warningBannerTitle}>D1a Isolation Active (Internal Exam)</div>
              <p className={styles.warningBannerText}>
                PostgreSQL trigger <code>trg_d1a_paper_visibility_guard</code> strictly forbids pushing internal exam papers to any institution other than{' '}
                <strong>{visibilityPaper.institution?.name}</strong>.
              </p>
            </div>
          ) : null}

          <div style={{ display: 'grid', gap: '0.5rem' }}>
            <span className={styles.label}>Current Manual Overrides</span>
            {(visibilityPaper.visibility_overrides || []).length === 0 ? (
              <span className={styles.metaSubtext}>
                No manual overrides set; automatic curriculum matching applies.
              </span>
            ) : (
              <div className={styles.depList}>
                {(visibilityPaper.visibility_overrides || []).map((ov) => (
                  <span
                    key={`${ov.institution_id}-${ov.source}`}
                    className={styles.depChip}
                    style={{ gap: '0.5rem' }}
                  >
                    <strong>{ov.decision.toUpperCase()}</strong>:{' '}
                    {ov.institution?.name || ov.institution_id}
                    {ov.reason ? ` (${ov.reason})` : ''}
                    <button
                      type="button"
                      className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                      style={{ height: '22px', padding: '0 0.45rem' }}
                      disabled={busyPaperId === visibilityPaper.id}
                      onClick={() =>
                        handleRemoveVisibilityOverride(visibilityPaper.id, ov.institution_id)
                      }
                    >
                      Remove
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSaveVisibility} style={{ display: 'grid', gap: '0.85rem' }}>
            <div className={styles.formGrid}>
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="vis-target-inst">
                  Target Institution
                </label>
                <select
                  id="vis-target-inst"
                  className={styles.compactSelect}
                  value={visTargetInstId}
                  disabled={isVisibilityInternal}
                  onChange={(e) => setVisTargetInstId(e.target.value)}
                >
                  {(isVisibilityInternal
                    ? [visibilityPaper.institution].filter(Boolean)
                    : allActiveInstitutions
                  ).map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="vis-decision">
                  Decision
                </label>
                <select
                  id="vis-decision"
                  className={styles.compactSelect}
                  value={visDecision}
                  onChange={(e) => setVisDecision(e.target.value)}
                >
                  <option value="include">Include (Manual Grant)</option>
                  <option value="exclude">Exclude (Manual Veto)</option>
                </select>
              </div>
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="vis-reason">
                  Reason (Audit Trail)
                </label>
                <input
                  id="vis-reason"
                  type="text"
                  className={styles.compactInput}
                  value={visReason}
                  onChange={(e) => setVisReason(e.target.value)}
                  placeholder="Optional reason..."
                />
              </div>
            </div>

            {isSelfExcludeWarning ? (
              <div className={styles.warningBanner}>
                <div className={styles.warningBannerTitle}>
                  Self-Exclusion Warning
                </div>
                <p className={styles.warningBannerText}>
                  Excluding this paper’s own conducting institution ({visibilityPaper.institution?.name}) hides it even from its own students unless you intend a takedown.
                </p>
              </div>
            ) : null}

            <div className={styles.actionRow}>
              <button
                type="submit"
                className={styles.smallBtnPrimary}
                disabled={busyPaperId === visibilityPaper.id || !visTargetInstId}
              >
                Save Visibility Override
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {deleteConfirmPaper ? (
        <section className={styles.warningBanner} role="alertdialog" aria-label="Confirm paper deletion">
          <div className={styles.warningBannerTitle}>
            Confirm Permanent Deletion · {deleteConfirmPaper.original_filename}
          </div>
          <p className={styles.warningBannerText}>
            This paper is unpublished and has never entered AI processing. Deleting it permanently removes the database record and PDF storage object at{' '}
            <code>{deleteConfirmPaper.storage_path}</code>. Audit logs remain permanently intact.
          </p>
          <div className={styles.actionRow}>
            <button
              type="button"
              className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
              disabled={busyPaperId === deleteConfirmPaper.id}
              onClick={handleConfirmDelete}
            >
              Confirm Permanent Delete
            </button>
            <button
              type="button"
              className={styles.smallBtn}
              disabled={busyPaperId === deleteConfirmPaper.id}
              onClick={() => setDeleteConfirmPaper(null)}
            >
              Cancel
            </button>
          </div>
        </section>
      ) : null}

      <section className={styles.panelCard} aria-label="Papers results table">
        <div className={styles.panelCardHeader}>
          <div>
            <h3 className={styles.panelCardTitle}>
              Papers ({total})
            </h3>
            <p className={styles.panelCardSubtitle}>
              Showing {papers.length === 0 ? 0 : offset + 1}–{offset + papers.length} of {total}
            </p>
          </div>
          <div className={styles.actionRow}>
            <button
              type="button"
              className={styles.smallBtn}
              disabled={offset === 0 || loading}
              onClick={() => fetchPapers(Math.max(0, offset - limit))}
            >
              ← Prev
            </button>
            <button
              type="button"
              className={styles.smallBtn}
              disabled={offset + papers.length >= total || loading}
              onClick={() => fetchPapers(offset + limit)}
            >
              Next →
            </button>
          </div>
        </div>

        {papers.length === 0 ? (
          <div className={styles.emptyState}>
            No papers matched the current filters.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Paper &amp; Subject</th>
                  <th>Institution &amp; Structure</th>
                  <th>Exam &amp; Eligibility</th>
                  <th>Status &amp; AI</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {papers.map((paper) => {
                  const subj = paper.scheme_subject || paper.offering_local_subject;
                  const isLocalSubj = Boolean(paper.offering_local_subject_id);
                  const eligList = (paper.student_categories || []).map((c) => c.student_category);
                  const aiSummary = resolveAiStatusSummary(paper);
                  const isBusy = busyPaperId === paper.id;

                  return (
                    <tr key={paper.id}>
                      <td>
                        <strong>{paper.title || paper.original_filename || 'Untitled PDF'}</strong>
                        <div className={styles.metaSubtext}>
                          {subj ? `${subj.subject_name} (${subj.subject_code})` : 'Subject'} ·{' '}
                          {isLocalSubj ? 'Local Elective' : 'Scheme Subject'}
                        </div>
                        <div className={styles.metaSubtext}>
                          {paper.original_filename} · {formatBytes(paper.file_size_bytes)}
                        </div>
                      </td>
                      <td>
                        <strong>{paper.institution?.short_name || paper.institution?.name}</strong>
                        <div className={styles.metaSubtext}>
                          {paper.program?.code} · {paper.scheme?.code} · Sem{' '}
                          {paper.semester?.semester_number}
                        </div>
                      </td>
                      <td>
                        <div>
                          {paper.examination_category?.display_name}
                          {paper.assessment_type ? ` (${paper.assessment_type.name})` : ''}
                        </div>
                        <div className={styles.metaSubtext}>
                          {paper.examination_session} ({paper.examination_year})
                        </div>
                        <div className={styles.depList} style={{ marginTop: '0.25rem' }}>
                          {eligList.map((cat) => (
                            <span key={cat} className={styles.depChip}>
                              {cat}
                            </span>
                          ))}
                          {(paper.visibility_overrides || []).length > 0 ? (
                            <span className={styles.depChip}>
                              {paper.visibility_overrides.length} override(s)
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'grid', gap: '0.35rem', justifyItems: 'start' }}>
                          <span
                            className={`${styles.statusBadge} ${
                              paper.is_published ? styles.statusActive : styles.roleBadgeEditor
                            }`}
                          >
                            {paper.is_published ? 'Published' : 'Unpublished Draft'}
                          </span>
                          <span className={`${styles.statusBadge} ${aiSummary.badgeClass}`}>
                            {aiSummary.label}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          <button
                            type="button"
                            className={
                              paper.is_published ? styles.smallBtn : styles.smallBtnPrimary
                            }
                            disabled={isBusy}
                            onClick={() => handlePublishToggle(paper)}
                          >
                            {paper.is_published ? 'Unpublish' : 'Publish'}
                          </button>

                          <button
                            type="button"
                            className={styles.smallBtn}
                            disabled={isBusy}
                            onClick={() => openVisibilityModal(paper)}
                          >
                            Visibility
                          </button>

                          <button
                            type="button"
                            className={styles.smallBtn}
                            disabled={isBusy}
                            onClick={() => openEligibilityModal(paper)}
                          >
                            Eligibility
                          </button>

                          <button
                            type="button"
                            className={styles.smallBtn}
                            onClick={() => setMetadataPaper(paper)}
                          >
                            Metadata
                          </button>

                          <Link
                            href={`/admin/papers/${paper.id}/intelligence`}
                            className={styles.smallBtn}
                            style={{ textDecoration: 'none' }}
                          >
                            View AI Intelligence
                          </Link>

                          <a
                            href={`/api/admin/papers/${paper.id}/pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.smallBtn}
                            style={{ textDecoration: 'none' }}
                          >
                            View PDF
                          </a>

                          {paper.can_hard_delete ? (
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                              disabled={isBusy}
                              onClick={() => setDeleteConfirmPaper(paper)}
                            >
                              Delete
                            </button>
                          ) : paper.hard_delete_blocked_reason === 'ai_processed' ? (
                            <span
                              className={styles.metaSubtext}
                              title={paper.hard_delete_blocked_message || ''}
                            >
                              AI-processed (hard delete locked; unpublish to hide)
                            </span>
                          ) : (
                            <span
                              className={styles.metaSubtext}
                              title={paper.hard_delete_blocked_message || ''}
                            >
                              Unpublish first to delete
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
