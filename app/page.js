import React from 'react';
import { CollectionPageData, WebsiteData } from '../lib/seo/structured-data';
import {
  academicPath,
  buildHomeMetadata,
  institutionDisplayLabel,
} from '../lib/seo/shared.mjs';
import Header from '../components/Header';
import HomeHero from '../components/HomeHero';
import InstitutionDirectory from '../components/InstitutionDirectory';
import Footer from '../components/Footer';
import { listInstitutions } from '../lib/data/catalogue.js';

export const revalidate = 60;
export const fetchCache = 'default-cache';

export async function generateMetadata() {
  const { data: institutions, error } = await listInstitutions();
  return buildHomeMetadata(error ? [] : institutions);
}

export default async function HomePage() {
  const { data: institutions, error } = await listInstitutions();
  const activeInstitutions = !error && Array.isArray(institutions) ? institutions : [];
  const collectionItems = activeInstitutions.map((inst) => ({
    name: institutionDisplayLabel(inst),
    path:
      inst.institution_type === 'university'
        ? `${academicPath(inst.code)}/colleges`
        : academicPath(inst.code),
  }));

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <WebsiteData />
      {collectionItems.length > 0 && (
        <CollectionPageData
          name="CollegePapers Institutional Directory"
          description={buildHomeMetadata(activeInstitutions).description}
          path="/"
          items={collectionItems}
        />
      )}
      <Header isLanding={true} />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <HomeHero />
        <InstitutionDirectory institutions={activeInstitutions} error={error} />
      </main>
      <Footer />
    </div>
  );
}
