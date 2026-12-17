'use client';

import React from 'react';
import SelectionCard from './SelectionCard';
import homeStyles from '../styles/components/home.module.css';
import cardStyles from '../styles/components/cards.module.css';
import { formatInstitutionLocation, institutionDisplayLabel } from '../lib/seo/shared.mjs';
import { useLanguage } from './LanguageProvider';

export default function InstitutionDirectory({ institutions = [], error = null }) {
  const { t } = useLanguage();

  return (
    <section id="directory" className={homeStyles.directoryBand} aria-labelledby="directory-heading">
      <div className={homeStyles.directoryInner}>
        <div className={homeStyles.directoryHeader}>
          <div>
            <h2 id="directory-heading" className={homeStyles.directoryHeading}>
              {t('directory.heading')}
            </h2>
            <p className={homeStyles.directorySubheading}>
              {t('directory.subheading')}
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
            {t('directory.error')}
          </div>
        )}

        {!error && institutions.length === 0 ? (
          <div className={homeStyles.emptyBandCard}>
            <h3 className={homeStyles.emptyBandTitle}>{t('directory.emptyTitle')}</h3>
            <p className={homeStyles.emptyBandText}>
              {t('directory.emptyText')}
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
