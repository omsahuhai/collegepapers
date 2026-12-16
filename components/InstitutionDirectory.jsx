"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import SelectionCard from './SelectionCard';
import homeStyles from '../styles/components/home.module.css';
import cardStyles from '../styles/components/cards.module.css';
import { formatInstitutionLocation, institutionDisplayLabel } from '../lib/seo/shared.mjs';

const TABS = [
  { id: 'university', desktopLabel: 'University', mobileLabel: 'University' },
  { id: 'affiliated', desktopLabel: 'Affiliated College', mobileLabel: 'Affiliated' },
  { id: 'autonomous', desktopLabel: 'Autonomous College', mobileLabel: 'Autonomous' },
];

function TabIcon({ id }) {
  if (id === 'university') {
    return (
      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M4 10h16M5 21V10m14 11V10M9 21v-7m6 7v-7M12 3l9 5H3l9-5z" />
      </svg>
    );
  }
  if (id === 'affiliated') {
    return (
      <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2m8-10a4 4 0 100-8 4 4 0 000 8zm14 10v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
    </svg>
  );
}

export default function InstitutionDirectory({ institutions = [], error = null }) {
  const [activeTab, setActiveTab] = useState('university');

  const universities = institutions.filter((i) => i.institution_type === 'university');
  const autonomousColleges = institutions.filter((i) => i.institution_type === 'autonomous_college');

  const visibleList =
    activeTab === 'university'
      ? universities
      : activeTab === 'autonomous'
        ? autonomousColleges
        : [];

  return (
    <section id="directory" className={homeStyles.directoryBand} aria-labelledby="directory-heading">
      <div className={homeStyles.directoryInner}>
        <div className={homeStyles.directoryHeader}>
          <div>
            <h2 id="directory-heading" className={homeStyles.directoryHeading}>
              Select Your University / Institute
            </h2>
            <p className={homeStyles.directorySubheading}>
              Choose your university or college to explore previous year question papers.
            </p>
          </div>

          <div className={homeStyles.tabStrip} role="tablist" aria-label="Institution category">
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`${homeStyles.tabButton} ${selected ? homeStyles.tabButtonActive : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <TabIcon id={tab.id} />
                  <span className={homeStyles.desktopTabLabel}>{tab.desktopLabel}</span>
                  <span className={homeStyles.mobileTabLabel}>{tab.mobileLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              marginTop: '1.5rem',
              background: 'color-mix(in srgb, var(--accent-orange) 12%, var(--surface-card))',
              border: '1px solid color-mix(in srgb, var(--accent-orange) 35%, transparent)',
              color: 'var(--accent-orange)',
              padding: '1rem',
              borderRadius: '12px',
              fontSize: '0.9rem',
            }}
          >
            Failed to load institutional registry. Please refresh the page or verify network connectivity.
          </div>
        )}

        {!error && activeTab === 'affiliated' ? (
          <div className={homeStyles.emptyBandCard} role="tabpanel">
            <h3 className={homeStyles.emptyBandTitle}>Browse Affiliated Colleges by University</h3>
            <p className={homeStyles.emptyBandText}>
              Affiliated colleges are grouped under their parent university. Choose a university below to see its affiliated colleges and campus departments.
            </p>
            {universities.length > 0 ? (
              <div className={homeStyles.quickLinksRow}>
                {universities.map((uni) => (
                  <Link
                    key={uni.id}
                    href={`/institutions/${uni.code}/colleges`}
                    className={homeStyles.quickLinkChip}
                  >
                    <span>{institutionDisplayLabel(uni)}</span>
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                ))}
              </div>
            ) : (
              <p className={homeStyles.emptyBandText}>No active universities are published in this catalogue yet.</p>
            )}
          </div>
        ) : !error && visibleList.length === 0 ? (
          <div className={homeStyles.emptyBandCard} role="tabpanel">
            <h3 className={homeStyles.emptyBandTitle}>
              {activeTab === 'autonomous'
                ? 'No autonomous colleges published yet'
                : 'No institutions published yet'}
            </h3>
            <p className={homeStyles.emptyBandText}>
              {activeTab === 'autonomous'
                ? 'Autonomous colleges added to the archive will appear here. You can still browse universities under the University tab.'
                : 'No verified institutions have been added to this catalogue yet.'}
            </p>
          </div>
        ) : !error ? (
          <div className={cardStyles.grid} role="tabpanel">
            {visibleList.map((institution) => (
              <SelectionCard
                key={institution.id}
                variant="row"
                name={institutionDisplayLabel(institution)}
                logoUrl={institution.logo_url}
                href={
                  institution.institution_type === 'university'
                    ? `/institutions/${institution.code}/colleges`
                    : `/institutions/${institution.code}`
                }
                metaText={formatInstitutionLocation(institution) || institution.short_name}
              />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
