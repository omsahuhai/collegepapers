'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from '../../../../styles/admin/admin.module.css';

const labels = {
  previous_year_papers: 'Previous-year Papers',
  ai_paper_intelligence: 'AI Paper Intelligence',
  pass_strategy: 'Pass Strategy',
  ai_student_assistant: 'AI Student Assistant',
  experimental_features: 'Experimental Features',
};

export default function FeatureFlagsView() {
  const [flags, setFlags] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await fetch('/api/admin/feature-flags', { cache: 'no-store' });
        const data = await result.json();
        if (!result.ok) throw new Error(data.error);
        if (active) setFlags(data.flags);
      } catch {
        if (active) setError('Unable to load feature flags.');
      }
    }
    load();
    return () => { active = false; };
  }, []);

  async function update(key, enabled) {
    setPending(true);
    setError('');
    try {
      const result = await fetch('/api/admin/feature-flags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, enabled }),
      });
      const data = await result.json();
      if (!result.ok || data.key !== key || typeof data.enabled !== 'boolean') throw new Error();
      setFlags((current) => ({ ...current, [key]: data.enabled }));
    } catch {
      setError('Unable to update the feature flag. The displayed setting is the last confirmed value.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main>
      <section className={styles.heroCard}>
        <h1>Feature Flags</h1>
        <Link href="/admin" className={styles.smallBtn}>Back to Dashboard</Link>
      </section>
      {error ? <div className={styles.alertError} role="alert">{error}</div> : null}
      {!flags && !error ? <p>Loading feature flags...</p> : null}
      {flags ? (
        <section aria-label="Feature flags" className={styles.tableWrap}>
          <table className={styles.adminTable}>
            <thead><tr><th>Feature</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {Object.entries(labels).map(([key, label]) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td>{flags[key] ? 'On' : 'Off'}</td>
                  <td>
                    <button type="button" className={styles.smallBtn} disabled={pending}
                      onClick={() => update(key, !flags[key])}
                      aria-label={`${flags[key] ? 'Disable' : 'Enable'} ${label}`}>
                      {flags[key] ? 'Turn off' : 'Turn on'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
