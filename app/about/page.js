import React from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import ComingSoonNotice from '../../components/ComingSoonNotice';
import { pageMetadata } from '../../lib/seo/shared.mjs';
import homeStyles from '../../styles/components/home.module.css';

export const metadata = pageMetadata(
  'About | CollegePapers',
  'About CollegePapers — a student-built, unofficial archive of previous year question papers with zero clutter and zero ads inside PDFs.',
  '/about'
);

export default function AboutPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header showNav={true} />
      <main className={homeStyles.infoMain}>
        <ComingSoonNotice
          eyebrow="About CollegePapers"
          title="Real exam papers. Zero clutter."
          description="CollegePapers is a student-built, unofficial archive of previous year question papers focused on PRSU Raipur and colleges across Chhattisgarh. Papers are collected by students after exams, kept free to access, and distributed with zero ads inside the PDFs."
          ctaHref="/"
          ctaLabel="Back to Home"
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div style={{ padding: '1rem 1.15rem', borderRadius: '12px', background: 'var(--surface-elevated)', border: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: '0.3rem' }}>Collected from real exams</h3>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Actual previous year question papers organized cleanly by institution, program, semester, and subject.
              </p>
            </div>
            <div style={{ padding: '1rem 1.15rem', borderRadius: '12px', background: 'var(--surface-elevated)', border: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: '0.3rem' }}>0 ads inside PDFs</h3>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Clean, study-focused files without popups, clickbait redirects, or cluttered overlays.
              </p>
            </div>
            <div style={{ padding: '1rem 1.15rem', borderRadius: '12px', background: 'var(--surface-elevated)', border: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: '0.3rem' }}>Free open access</h3>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Download and bookmark papers anytime without mandatory sign-ups or paywalls.
              </p>
            </div>
          </div>
        </ComingSoonNotice>
      </main>
      <Footer />
    </div>
  );
}
