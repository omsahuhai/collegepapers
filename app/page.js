import React from 'react';
import { WebsiteData } from '../lib/seo/structured-data';
import { pageMetadata } from '../lib/seo/shared.mjs';
import Header from '../components/Header';
import SelectionCard from '../components/SelectionCard';
import { listInstitutions } from '../lib/data/catalogue.js';
import styles from '../styles/components/cards.module.css';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export const metadata = pageMetadata(
  'CollegePapers | Previous Year Question Papers',
  'Find previous year question papers by institution, programme, semester and subject on CollegePapers.',
  '/'
);

export default async function HomePage() {
  const { data: institutions, error } = await listInstitutions();

  return (
    <main className="container animate-fade-in">
      <WebsiteData />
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
          </div>
        </div>
        {error && (
          <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: 'var(--accent-orange)', padding: '1rem', borderRadius: '12px', fontSize: '0.9rem' }}>
            Failed to load institutional registry. Please refresh the page or verify network connectivity.
          </div>
        )}
        {!error && (!institutions || institutions.length === 0) && (
          <p>No verified institutions have been added to this development catalogue yet.</p>
        )}
        <div className={styles.grid}>
          {(institutions || []).map((institution) => (
            <SelectionCard
              key={institution.id}
              name={institution.name}
              logoUrl={institution.logo_url}
              href={
                institution.institution_type === 'university'
                  ? `/institutions/${institution.code}/colleges`
                  : `/institutions/${institution.code}`
              }
              metaText={[institution.district, institution.state].filter(Boolean).join(', ') || institution.short_name}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
