'use client';

import React, { useMemo, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import PapersListManager from './PapersListManager.jsx';
import SinglePaperUploadWizard from './SinglePaperUploadWizard.jsx';
import BulkPaperUploadWizard from './BulkPaperUploadWizard.jsx';

const TABS = [
  { id: 'manage', label: 'Manage Papers' },
  { id: 'single-upload', label: 'Upload Single Paper' },
  { id: 'bulk-upload', label: 'Bulk Upload (Multiple PDFs)' },
];

export default function PapersWorkspace({ initialData }) {
  const [activeTab, setActiveTab] = useState('manage');
  const [refreshSignal, setRefreshSignal] = useState(0);

  const stats = useMemo(() => {
    const sample = initialData?.initialList?.papers || [];
    const total = initialData?.initialList?.total || 0;
    const publishedInPage = sample.filter((p) => p.is_published).length;
    const processedInPage = sample.filter((p) => Boolean(p.paper_intelligence)).length;
    return { total, publishedInPage, processedInPage };
  }, [initialData]);

  function handlePaperCreated() {
    setRefreshSignal((s) => s + 1);
  }

  const roleSummary =
    initialData.role === 'super_admin'
      ? 'Full global paper upload, bulk batching, publish/unpublish, D1a visibility overrides, and safe draft deletion across all institutions.'
      : `Full upload, bulk batching, publish/unpublish, eligibility, and visibility management strictly scoped to ${
          initialData.scopedInstitutions?.[0]?.name || 'your assigned institution'
        }.`;

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <div className={styles.heroCard}>
        <div className={styles.heroTop}>
          <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
            Active ·{' '}
            {initialData.role === 'super_admin'
              ? 'Super Admin'
              : initialData.role === 'institution_admin'
                ? 'Institution Admin'
                : 'Paper Editor'}
          </span>
          <span className={styles.scopePill}>
            {initialData.role === 'super_admin'
              ? 'All Institutions'
              : initialData.scopedInstitutions?.[0]?.code || 'Institution Scoped'}
          </span>
        </div>
        <h1 className={styles.heroTitle}>Papers Upload &amp; Management Console</h1>
        <p className={styles.heroDesc}>{roleSummary}</p>

        <div className={styles.statsRow}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.total}</div>
            <div className={styles.statCaption}>Scoped Papers</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{initialData.programs.length}</div>
            <div className={styles.statCaption}>Programs</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{initialData.schemes.length}</div>
            <div className={styles.statCaption}>Schemes</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{initialData.assessmentTypes.length}</div>
            <div className={styles.statCaption}>Assessment Types</div>
          </div>
        </div>
      </div>

      <div className={styles.tabBar} role="tablist" aria-label="Papers console sections">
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

      {activeTab === 'manage' ? (
        <PapersListManager
          role={initialData.role}
          scopedInstitutionId={initialData.scopedInstitutionId}
          institutions={initialData.scopedInstitutions}
          allActiveInstitutions={initialData.allActiveInstitutions}
          programs={initialData.programs}
          schemes={initialData.schemes}
          semesters={initialData.semesters}
          schemeSubjects={initialData.schemeSubjects}
          localSubjects={initialData.localSubjects}
          examinationCategories={initialData.examinationCategories}
          initialList={initialData.initialList}
          refreshSignal={refreshSignal}
        />
      ) : null}

      {activeTab === 'single-upload' ? (
        <SinglePaperUploadWizard
          role={initialData.role}
          scopedInstitutionId={initialData.scopedInstitutionId}
          institutions={initialData.scopedInstitutions}
          programs={initialData.programs}
          schemes={initialData.schemes}
          semesters={initialData.semesters}
          schemeSubjects={initialData.schemeSubjects}
          offerings={initialData.offerings}
          adoptions={initialData.adoptions}
          localSubjects={initialData.localSubjects}
          assessmentTypes={initialData.assessmentTypes}
          examinationCategories={initialData.examinationCategories}
          onPaperCreated={handlePaperCreated}
          onSwitchToManage={() => {
            setRefreshSignal((s) => s + 1);
            setActiveTab('manage');
          }}
        />
      ) : null}

      {activeTab === 'bulk-upload' ? (
        <BulkPaperUploadWizard
          role={initialData.role}
          scopedInstitutionId={initialData.scopedInstitutionId}
          institutions={initialData.scopedInstitutions}
          programs={initialData.programs}
          schemes={initialData.schemes}
          semesters={initialData.semesters}
          schemeSubjects={initialData.schemeSubjects}
          offerings={initialData.offerings}
          adoptions={initialData.adoptions}
          localSubjects={initialData.localSubjects}
          assessmentTypes={initialData.assessmentTypes}
          examinationCategories={initialData.examinationCategories}
          onPaperCreated={handlePaperCreated}
          onSwitchToManage={() => {
            setRefreshSignal((s) => s + 1);
            setActiveTab('manage');
          }}
        />
      ) : null}
    </div>
  );
}
