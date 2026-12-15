import React from 'react';
import { CollectionPageData, WebsiteData } from '../lib/seo/structured-data';
import {
  academicPath,
  buildHomeMetadata,
  formatInstitutionLocation,
  institutionDisplayLabel,
} from '../lib/seo/shared.mjs';
import Header from '../components/Header';
import SelectionCard from '../components/SelectionCard';
import { listInstitutions } from '../lib/data/catalogue.js';
import styles from '../styles/components/cards.module.css';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata() {
  const { data: institutions, error } = await listInstitutions();
  return buildHomeMetadata(error ? [] : institutions);
}

export default async function HomePage() {
  const { data: institutions, error } = await listInstitutions();
  const activeInstitutions = !error && Array.isArray(institutions) ? institutions : [];
  const locations = [];
  const seenLocations = new Set();
  for (const inst of activeInstitutions) {
    const loc = formatInstitutionLocation(inst);
    if (!loc) continue;
    const key = loc.toLowerCase();
    if (seenLocations.has(key)) continue;
    seenLocations.add(key);
    locations.push(loc);
  }

  const collectionItems = activeInstitutions.map((inst) => ({
    name: institutionDisplayLabel(inst),
    path:
      inst.institution_type === 'university'
        ? `${academicPath(inst.code)}/colleges`
        : academicPath(inst.code),
  }));

  const summaryText =
    activeInstitutions.length > 0
      ? `${activeInstitutions.length} active ${
          activeInstitutions.length === 1 ? 'institution' : 'institutions'
        }${locations.length > 0 ? ` across ${locations.slice(0, 3).join('; ')}` : ''}.`
      : null;

  return (
    <main className="container animate-fade-in">
      <WebsiteData />
      {collectionItems.length > 0 && (
        <CollectionPageData
          name="CollegePapers Institutional Directory"
          description={buildHomeMetadata(activeInstitutions).description}
          path="/"
          items={collectionItems}
        />
      )}
      <Header isLanding={true} />
      <section className="glass-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.75rem' }}>
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-cyan)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Institutional Directory
            </span>
            <h2 style={{ fontSize: '1.5rem', marginTop: '0.25rem', fontWeight: 700 }}>
              Select Your University / Institute
            </h2>
            {summaryText && (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.35rem' }}>
                {summaryText}
              </p>
            )}
          </div>
        </div>
        {error && (
          <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: 'var(--accent-orange)', padding: '1rem', borderRadius: '12px', fontSize: '0.9rem' }}>
            Failed to load institutional registry. Please refresh the page or verify network connectivity.
          </div>
        )}
        {!error && activeInstitutions.length === 0 && (
          <p>No verified institutions have been added to this development catalogue yet.</p>
        )}
        <div className={styles.grid}>
          {activeInstitutions.map((institution) => (
            <SelectionCard
              key={institution.id}
              name={institution.name}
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
      </section>
    </main>
  );
}
