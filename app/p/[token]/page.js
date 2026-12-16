import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '../../../components/Header';
import Footer from '../../../components/Footer';
import ShareRedirectClient from '../../../components/ShareRedirectClient';
import { resolvePublicPaperById } from '../../../lib/data/public-paper.js';
import { readFeatureFlags } from '../../../lib/feature-flags.js';
import {
  absoluteUrl,
  academicPath,
  buildPaperSocialCard,
  noIndexMetadata,
  socialInstitutionLabel,
  socialProgramLabel,
} from '../../../lib/seo/shared.mjs';
import { buildPaperArchiveHref, decodePaperShareToken, extractPaperYear } from '../../../lib/share.js';
import homeStyles from '../../../styles/components/home.module.css';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

async function resolveShareTarget(token, searchParams) {
  const decoded = decodePaperShareToken(token);
  if (!decoded) return null;

  const flags = await readFeatureFlags(['previous_year_papers']);
  if (!flags.previous_year_papers) return null;

  const query = await searchParams;
  const preferredInstitution = String(query?.i || '').trim() || null;
  const preferredOffering = String(query?.o || '').trim() || null;

  const resolved = await resolvePublicPaperById(
    decoded.paperId,
    decoded.category,
    preferredOffering,
    preferredInstitution
  );
  if (!resolved.found || !resolved.paper) return null;

  const { paper, context } = resolved;
  const archiveHref = buildPaperArchiveHref(
    { ...paper, _category: context.studentCategory },
    { includePaperRef: true }
  );
  if (archiveHref === '#') return null;

  const cleanSubjectPath = academicPath(
    paper.institution_code,
    paper.offering_code,
    paper.semester_number,
    { subject_code: paper.subject_code, subject_name: paper.subject_name }
  );

  const shareParams = new URLSearchParams();
  if (preferredInstitution) shareParams.set('i', preferredInstitution);
  if (preferredOffering) shareParams.set('o', preferredOffering);
  const tokenQuery = shareParams.toString();
  const sharePath = `/p/${encodeURIComponent(String(token))}${tokenQuery ? `?${tokenQuery}` : ''}`;

  return {
    paper,
    context,
    archiveHref,
    cleanSubjectPath,
    sharePath,
  };
}

export async function generateMetadata({ params, searchParams }) {
  const { token } = await params;
  const resolved = await resolveShareTarget(token, searchParams);
  if (!resolved) {
    return noIndexMetadata();
  }

  const { paper, context, cleanSubjectPath, sharePath } = resolved;
  const sessionLabel = paper.examination_session || extractPaperYear(paper) || '';
  const social = buildPaperSocialCard({
    institution: context.institution,
    offering: context.offering,
    semesterNumber: paper.semester_number,
    subjectName: paper.subject_name,
    examType: paper.exam_type || 'Question Paper',
    sessionLabel,
    urlPath: sharePath,
  });

  const seoTitle = `${social.title} | CollegePapers`;

  return {
    title: seoTitle,
    description: social.description,
    robots: { index: false, follow: false },
    alternates: { canonical: absoluteUrl(cleanSubjectPath) },
    openGraph: {
      title: social.title,
      description: social.description,
      url: social.url,
      siteName: 'CollegePapers',
      type: 'website',
      images: [social.image],
    },
    twitter: {
      card: 'summary_large_image',
      title: social.title,
      description: social.description,
      images: [social.image],
    },
  };
}

export default async function SharedPaperPage({ params, searchParams }) {
  const { token } = await params;
  const resolved = await resolveShareTarget(token, searchParams);
  if (!resolved) {
    notFound();
  }

  const { paper, context, archiveHref } = resolved;
  const courseShort = socialProgramLabel(context.offering);
  const instShort = socialInstitutionLabel(context.institution);
  const sessionLabel = paper.examination_session || extractPaperYear(paper) || '';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <ShareRedirectClient targetUrl={archiveHref} />
      <Header />
      <main className={homeStyles.infoMain} style={{ flex: 1 }}>
        <div className={homeStyles.heroInner}>
          <div className={homeStyles.infoCard} style={{ maxWidth: '640px', marginInline: 'auto' }}>
            <span className={homeStyles.eyebrow}>
              {[courseShort, paper.semester_number ? `Semester ${paper.semester_number}` : '']
                .filter(Boolean)
                .join(' · ') || 'Question Paper'}
            </span>
            <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', margin: 0 }}>
              {paper.subject_name}
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              {[paper.exam_type, sessionLabel, instShort].filter(Boolean).join(' · ')}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
              <Link
                href={archiveHref}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0.7rem 1.3rem',
                  borderRadius: '12px',
                  background: 'var(--accent-deep)',
                  color: 'var(--on-accent)',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Open Question Paper
              </Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
