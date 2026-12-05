'use client';

import React, { useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import ProgramsSchemesManager from './ProgramsSchemesManager.jsx';
import OfferingsAdoptionsManager from './OfferingsAdoptionsManager.jsx';
import AssessmentTypesManager from './AssessmentTypesManager.jsx';

const TABS = [
  { id: 'programs-schemes', label: 'Programs & Schemes' },
  { id: 'offerings', label: 'Offerings, Adoptions & Local Subjects' },
  { id: 'assessment-types', label: 'Assessment Types' },
];

export default function CurriculumWorkspace({ initialData }) {
  const [data, setData] = useState(initialData);
  const [activeTab, setActiveTab] = useState(
    initialData.role === 'super_admin' ? 'programs-schemes' : 'offerings'
  );
  const [refreshError, setRefreshError] = useState('');

  async function refreshCurriculum() {
    setRefreshError('');
    try {
      const [progRes, schRes, offRes, atRes] = await Promise.all([
        fetch('/api/admin/programs', { cache: 'no-store' }),
        fetch('/api/admin/schemes', { cache: 'no-store' }),
        fetch('/api/admin/offerings', { cache: 'no-store' }),
        fetch('/api/admin/assessment-types', { cache: 'no-store' }),
      ]);

      const [progJson, schJson, offJson, atJson] = await Promise.all([
        progRes.json().catch(() => ({})),
        schRes.json().catch(() => ({})),
        offRes.json().catch(() => ({})),
        atRes.json().catch(() => ({})),
      ]);

      if (!progRes.ok || !schRes.ok || !offRes.ok || !atRes.ok) {
        setRefreshError('Partially failed refreshing curriculum lists.');
        return;
      }

      setData((prev) => ({
        ...prev,
        programs: progJson.programs || prev.programs,
        schemes: schJson.schemes || prev.schemes,
        semesters: schJson.semesters || prev.semesters,
        schemeSubjects: schJson.schemeSubjects || prev.schemeSubjects,
        offerings: offJson.offerings || prev.offerings,
        adoptions: offJson.adoptions || prev.adoptions,
        localSubjects: offJson.localSubjects || prev.localSubjects,
        assessmentTypes: atJson.assessmentTypes || prev.assessmentTypes,
        examinationCategories: atJson.examinationCategories || prev.examinationCategories,
        dependencies: {
          ...prev.dependencies,
          ...(progJson.dependencies || {}),
          ...(schJson.dependencies || {}),
          ...(atJson.dependencies || {}),
        },
      }));
    } catch {
      setRefreshError('Network error refreshing curriculum state.');
    }
  }

  const roleSummary =
    data.role === 'super_admin'
      ? 'Full global authority across programs, university schemes, semesters, subjects, and every institution’s offerings & assessment types.'
      : data.role === 'institution_admin'
        ? 'Manage course offerings, adopt existing global schemes across batch ranges, register local electives, and configure internal assessment types for your institution.'
        : 'Read-only workspace showing valid programs, adopted schemes, semester subjects, local electives, and assessment types for paper uploads.';

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <div className={styles.heroCard}>
        <div className={styles.heroTop}>
          <span className={styles.activePill}>
            Active ·{' '}
            {data.role === 'super_admin'
              ? 'Super Admin'
              : data.role === 'institution_admin'
                ? 'Institution Admin'
                : 'Paper Editor (Read-Only)'}
          </span>
        </div>
        <h1 className={styles.heroTitle}>Curriculum &amp; Academic Structure</h1>
        <p className={styles.heroDesc}>{roleSummary}</p>

        <div className={styles.statsRow}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{data.programs.length}</div>
            <div className={styles.statCaption}>Programs</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{data.schemes.length}</div>
            <div className={styles.statCaption}>Global Schemes</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{data.offerings.length}</div>
            <div className={styles.statCaption}>Scoped Offerings</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{data.adoptions.length}</div>
            <div className={styles.statCaption}>Batch Adoptions</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{data.assessmentTypes.length}</div>
            <div className={styles.statCaption}>Assessment Types</div>
          </div>
        </div>
      </div>

      {refreshError ? <div className={styles.alertError}>{refreshError}</div> : null}

      <div className={styles.tabBar} role="tablist" aria-label="Curriculum sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`${styles.tabBtn} ${activeTab === tab.id ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'programs-schemes' ? (
        <ProgramsSchemesManager
          canWriteGlobal={data.canWriteGlobal}
          institutions={data.institutions}
          programs={data.programs}
          schemes={data.schemes}
          semesters={data.semesters}
          schemeSubjects={data.schemeSubjects}
          dependencies={data.dependencies}
          onRefresh={refreshCurriculum}
        />
      ) : null}

      {activeTab === 'offerings' ? (
        <OfferingsAdoptionsManager
          role={data.role}
          scopedInstitutionId={data.scopedInstitutionId}
          canWriteInstitutionOwned={data.canWriteInstitutionOwned}
          institutions={data.institutions}
          programs={data.programs}
          schemes={data.schemes}
          semesters={data.semesters}
          schemeSubjects={data.schemeSubjects}
          offerings={data.offerings}
          adoptions={data.adoptions}
          localSubjects={data.localSubjects}
          dependencies={data.dependencies}
          onRefresh={refreshCurriculum}
        />
      ) : null}

      {activeTab === 'assessment-types' ? (
        <AssessmentTypesManager
          role={data.role}
          scopedInstitutionId={data.scopedInstitutionId}
          canWriteInstitutionOwned={data.canWriteInstitutionOwned}
          institutions={data.institutions}
          assessmentTypes={data.assessmentTypes}
          examinationCategories={data.examinationCategories}
          dependencies={data.dependencies}
          onRefresh={refreshCurriculum}
        />
      ) : null}
    </div>
  );
}
