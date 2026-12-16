import React from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import { buildOgImageUrl, pageMetadata } from '../../lib/seo/shared.mjs';
import homeStyles from '../../styles/components/home.module.css';

export const metadata = pageMetadata(
  'About | CollegePapers',
  'About CollegePapers — mission, unofficial notice, legal terms, privacy practices, and contact information.',
  '/about',
  {
    title: 'About CollegePapers',
    description: 'Student-built archive of previous year question papers. No ads inside PDFs.',
    image: {
      url: buildOgImageUrl({
        kind: 'hub',
        eyebrow: 'About CollegePapers',
        title: 'Real exam papers. Zero clutter.',
        subtitle: 'Student-built archive · Unofficial & free to access',
        college: 'PRSU & Affiliated Colleges',
      }),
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
      <main className={homeStyles.infoMain}>
        <div className={homeStyles.heroInner}>
          <div className={homeStyles.infoCard} style={{ gap: '1.75rem' }}>
            <section aria-labelledby="about-heading">
              <span className={homeStyles.eyebrowPill} style={{ marginBottom: '0.85rem' }}>
                About CollegePapers
              </span>
              <h1
                id="about-heading"
                className={homeStyles.heroTitle}
                style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', marginBottom: '0.75rem' }}
              >
                Real exam papers. <span style={{ color: 'var(--accent-primary)' }}>Zero clutter.</span>
              </h1>
              <p className={homeStyles.heroSubtitle} style={{ maxWidth: '68ch' }}>
                We built CollegePapers so students can reach verified previous year question papers in seconds without wading through popups, broken redirects, or cluttered ad-heavy PDFs. Papers are collected by students after exams, organized cleanly by university, college, program, semester, and subject, and kept completely free to access.
              </p>
            </section>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '1rem',
              }}
            >
              <div
                style={{
                  padding: '1.1rem 1.2rem',
                  borderRadius: '12px',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <h2 style={{ fontSize: '0.96rem', marginBottom: '0.35rem' }}>Collected from real exams</h2>
                <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  We curate actual previous year question papers across PRSU Raipur and participating institutes so you can study real exam patterns.
                </p>
              </div>
              <div
                style={{
                  padding: '1.1rem 1.2rem',
                  borderRadius: '12px',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <h2 style={{ fontSize: '0.96rem', marginBottom: '0.35rem' }}>0 ads inside PDFs</h2>
                <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  Every file we serve stays clean and distraction-free—no promotional inserts, watermarks blocking questions, or forced delays.
                </p>
              </div>
              <div
                style={{
                  padding: '1.1rem 1.2rem',
                  borderRadius: '12px',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <h2 style={{ fontSize: '0.96rem', marginBottom: '0.35rem' }}>Free open access</h2>
                <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                  We never lock papers behind paywalls or mandatory sign-ups. Bookmark papers locally and download anytime before exams.
                </p>
              </div>
            </div>

            <section
              aria-labelledby="legal-heading"
              style={{
                paddingTop: '1.25rem',
                borderTop: '1px solid var(--header-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <h2 id="legal-heading" style={{ fontSize: '1.15rem' }}>
                Unofficial Notice &amp; Legal Disclaimer
              </h2>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                CollegePapers is an independent, student-run academic archive. We are not affiliated with, endorsed by, or officially connected to Pt. Ravishankar Shukla University (PRSU) or any other university, autonomous college, or examination board. All question papers, curriculum titles, and institutional names are provided strictly for non-commercial student study, exam preparation, and educational reference.
              </p>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                While we work carefully to keep papers accurate and clearly categorized, students should always verify official examination timetables, syllabi, and circulars directly through their university or college notice board.
              </p>
            </section>

            <section
              aria-labelledby="privacy-heading"
              style={{
                paddingTop: '1.25rem',
                borderTop: '1px solid var(--header-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <h2 id="privacy-heading" style={{ fontSize: '1.15rem' }}>
                Privacy &amp; Data Practices
              </h2>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                We respect student privacy and keep data collection minimal. You do not need an account, email address, or login to browse or download papers on CollegePapers.
              </p>
              <ul
                style={{
                  paddingLeft: '1.25rem',
                  fontFamily: 'var(--font-body)',
                  fontSize: '0.9rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.65,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <li>
                  <strong>Local browser storage:</strong> Your bookmarked papers (Saved PYQs) and light/dark theme preference are saved locally in your browser via <code style={{ fontFamily: 'var(--font-mono)', fontSize: '0.84em' }}>localStorage</code> and can be cleared anytime.
                </li>
                <li>
                  <strong>Aggregated archive metrics:</strong> We record lightweight, anonymized download and navigation telemetry strictly to keep the archive reliable and understand which subjects need more papers—never to track or profile individual students.
                </li>
                <li>
                  <strong>No third-party ad trackers:</strong> We do not sell personal data or embed intrusive advertising networks inside question papers.
                </li>
              </ul>
            </section>

            <section
              aria-labelledby="contact-heading"
              className={homeStyles.contactBanner}
            >
              <h2 id="contact-heading" className={homeStyles.contactBannerTitle}>
                Copyright, Takedowns &amp; Paper Submissions
              </h2>
              <p className={homeStyles.contactBannerBody}>
                If you are an institution representative, faculty member, or rights holder requesting correction or removal of a document—or a student who would like to contribute missing exam papers—please contact us at{' '}
                <a href="mailto:praveensahukwd0@gmail.com" className={homeStyles.contactMailLink}>
                  praveensahukwd0@gmail.com
                </a>
                . We review all takedown, accuracy, and contribution requests promptly.
              </p>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
