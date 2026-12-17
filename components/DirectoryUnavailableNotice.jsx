'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from './LanguageProvider';

export default function DirectoryUnavailableNotice() {
  const { t } = useLanguage();

  return (
    <main className="container">
      <section className="glass-panel" style={{ padding: '2rem' }}>
        <h1>{t('error.unavailableTitle')}</h1>
        <p>{t('error.unavailableBody')}</p>
        <Link href="/">{t('error.backLink')}</Link>
      </section>
    </main>
  );
}
