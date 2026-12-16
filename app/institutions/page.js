import React from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import ComingSoonNotice from '../../components/ComingSoonNotice';
import InstitutionDirectory from '../../components/InstitutionDirectory';
import { listInstitutions } from '../../lib/data/catalogue.js';
import { buildOgImageUrl, pageMetadata } from '../../lib/seo/shared.mjs';
import homeStyles from '../../styles/components/home.module.css';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export const metadata = pageMetadata(
  'Institutions | CollegePapers',
  'Browse universities and autonomous colleges on CollegePapers or request new institute paper archives.',
  '/institutions',
  {
    title: 'Institutions — CollegePapers',
    description: 'Select your university or college to browse previous year papers.',
    image: {
      url: buildOgImageUrl({
        kind: 'hub',
        eyebrow: 'Institutions Directory',
        title: 'Browse by University or Institute',
        subtitle: 'Previous year question papers by college and semester',
        college: 'CollegePapers',
      }),
      width: 1200,
      height: 630,
      alt: 'Institutions — CollegePapers',
    },
  }
);

export default async function InstitutionsIndexPage() {
  const { data: institutions, error } = await listInstitutions();
  const activeInstitutions = !error && Array.isArray(institutions) ? institutions : [];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <section className={homeStyles.infoMain} style={{ flex: 0, paddingBottom: '2rem' }}>
          <ComingSoonNotice
            eyebrow="Institutions Directory"
            title="Universities & Colleges"
            description="Select an active university or autonomous college below to open its courses, semesters, and previous year question papers. Expanded multi-institute listings are being rolled out."
            ctaHref={null}
          />
        </section>
        <InstitutionDirectory institutions={activeInstitutions} error={error} />
      </main>
      <Footer />
    </div>
  );
}
