import React from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import ComingSoonNotice from '../../components/ComingSoonNotice';
import { SOCIAL_SHARE_IMAGE_URL, pageMetadata } from '../../lib/seo/shared.mjs';
import homeStyles from '../../styles/components/home.module.css';

export const metadata = pageMetadata(
  'Programs | CollegePapers',
  'Browse degree programs and semester-wise previous year question papers on CollegePapers.',
  '/programs',
  {
    title: 'Degree Programs — CollegePapers',
    description: 'Browse previous year question papers by degree programme and semester.',
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: 'Degree Programs — CollegePapers',
    },
  }
);

export default function ProgramsPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <main className={homeStyles.infoMain}>
        <ComingSoonNotice
          eyebrowKey="programs.eyebrow"
          titleKey="programs.title"
          descriptionKey="programs.description"
          ctaHref="/institutions"
          ctaLabelKey="programs.cta"
        />
      </main>
      <Footer />
    </div>
  );
}
