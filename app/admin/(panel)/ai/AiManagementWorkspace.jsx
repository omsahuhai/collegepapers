'use client';

import React, { useState } from 'react';
import styles from '@/styles/admin/admin.module.css';
import AiPipelineDashboard from './AiPipelineDashboard.jsx';
import AnalyticsConsole from '../analytics/AnalyticsConsole.jsx';

export default function AiManagementWorkspace({
  initialPipelineData,
  initialAnalyticsData,
  initialTab = 'pipeline',
}) {
  const [activeTab, setActiveTab] = useState(
    initialTab === 'analytics' ? 'analytics' : 'pipeline'
  );

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      <div className={styles.tabBar} role="tablist" aria-label="AI Management views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pipeline'}
          className={`${styles.tabButton} ${activeTab === 'pipeline' ? styles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('pipeline')}
        >
          Pipeline &amp; Jobs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'analytics'}
          className={`${styles.tabButton} ${activeTab === 'analytics' ? styles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          Comparison Groups &amp; Analytics
        </button>
      </div>

      {activeTab === 'pipeline' ? (
        <AiPipelineDashboard initialData={initialPipelineData} />
      ) : (
        <AnalyticsConsole initialData={initialAnalyticsData} />
      )}
    </div>
  );
}
