import React from 'react';
import SelectionCard from './SelectionCard';
import homeStyles from '../styles/components/home.module.css';
import cardStyles from '../styles/components/cards.module.css';
import { formatInstitutionLocation, institutionDisplayLabel } from '../lib/seo/shared.mjs';

export default function InstitutionDirectory({ institutions = [], error = null }) {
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

        {!error && institutions.length === 0 ? (
          <div className={homeStyles.emptyBandCard}>
            <h3 className={homeStyles.emptyBandTitle}>No institutions published yet</h3>
            <p className={homeStyles.emptyBandText}>
              No verified institutions have been added to this catalogue yet.
            </p>
          </div>
        ) : !error ? (
          <div className={cardStyles.grid}>
            {institutions.map((institution) => (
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
