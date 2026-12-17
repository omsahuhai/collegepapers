import React from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import AboutContent from '../../components/AboutContent';
import { SOCIAL_SHARE_IMAGE_URL, pageMetadata } from '../../lib/seo/shared.mjs';

export const metadata = pageMetadata(
  'About | CollegePapers',
  'About CollegePapers — mission, unofficial notice, legal terms, privacy practices, and contact information.',
  '/about',
  {
    title: 'About CollegePapers',
    description: 'Student-built archive of previous year question papers. No ads inside PDFs.',
    image: {
      url: SOCIAL_SHARE_IMAGE_URL,
      width: 1200,
      height: 630,
      alt: 'About CollegePapers',
    },
  }
);

export default function AboutPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <AboutContent />
      <Footer />
    </div>
  );
}
