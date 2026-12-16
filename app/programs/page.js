import React from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import ComingSoonNotice from '../../components/ComingSoonNotice';
import { pageMetadata } from '../../lib/seo/shared.mjs';
import homeStyles from '../../styles/components/home.module.css';

export const metadata = pageMetadata(
  'Programs | CollegePapers',
  'Browse degree programs and semester-wise previous year question papers on CollegePapers.',
  '/programs'
);

export default function ProgramsPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header showNav={true} />
      <main className={homeStyles.infoMain}>
        <ComingSoonNotice
          eyebrow="Degree Programs"
          title="Browse by Program"
          description="Cross-institution program filtering is coming soon. Meanwhile, select your university or college first to browse every active degree program, semester, and subject archive."
          ctaHref="/institutions"
          ctaLabel="Choose Your Institution"
        />
      </main>
      <Footer />
    </div>
  );
}
