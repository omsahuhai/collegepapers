'use client';

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import styles from '../../../../styles/admin/admin.module.css';
import PapersListManager from './PapersListManager.jsx';
import SinglePaperUploadWizard from './SinglePaperUploadWizard.jsx';

import BulkPaperUploadWizard from './BulkPaperUploadWizard.jsx';

const TABS = [
  { id: 'manage', label: 'Manage Papers' },
  { id: 'single-upload', label: 'Upload Single Paper' },
  { id: 'bulk-upload', label: 'Bulk Upload' },
];

export default function PapersWorkspace({ initialData, recoveryScope }) {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState(searchParams.get('upload') === '1' ? 'single-upload' : 'manage');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [bulkOpened, setBulkOpened] = useState(false);
  const [uploadDirty, setUploadDirty] = useState(false);


  function handlePaperCreated() {
    setRefreshSignal((s) => s + 1);
  }

  return (
    <div className={styles.workspaceStack}>
      <h1>Papers</h1>

      <div className={styles.tabBar} role="tablist" aria-label="Papers console sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`${styles.tabBtn} ${activeTab === tab.id ? styles.tabBtnActive : ''}`}
            onClick={() => {
              if (activeTab === 'single-upload' && tab.id !== activeTab && uploadDirty && !window.confirm('Leave this upload? Your selected PDF and form details will be lost.')) return;
              if (tab.id === 'bulk-upload') setBulkOpened(true);
              setActiveTab(tab.id);
            }}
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
          onUploadPaper={() => setActiveTab('single-upload')}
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
          onDirtyChange={setUploadDirty}
          onSwitchToManage={() => {
            setRefreshSignal((s) => s + 1);
            setActiveTab('manage');
          }}
        />
      ) : null}
      {bulkOpened ? (
        <div hidden={activeTab !== 'bulk-upload'}>
          <BulkPaperUploadWizard initialData={initialData} recoveryScope={recoveryScope} onPapersChanged={handlePaperCreated} />
        </div>
      ) : null}
    </div>
  );
}
