import React from 'react';
import { notFound } from 'next/navigation';
import ThemeToggle from '../../components/ThemeToggle';
import {
  getDevelopmentAccessConfig,
  isDevelopmentDeployment,
  sanitizeDevRedirectPath,
} from '../../lib/development-access.mjs';
import DevAccessForm from './DevAccessForm';
import styles from './dev-access.module.css';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export const metadata = {
  title: 'Development Access | CollegePapers',
  description: 'Restricted staging preview access for CollegePapers development.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function DevAccessPage({ searchParams }) {
  if (!isDevelopmentDeployment()) {
    notFound();
  }

  const query = await searchParams;
  const nextPath = sanitizeDevRedirectPath(query?.next);
  const config = getDevelopmentAccessConfig();

  return (
    <main className={`${styles.viewport} animate-fade-in`}>
      <div className={styles.topUtility}>
        <ThemeToggle />
      </div>
      <DevAccessForm nextPath={nextPath} isConfigured={config.ok} />
    </main>
  );
}
