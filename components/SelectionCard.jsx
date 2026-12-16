"use client";

import React, { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from '../styles/components/cards.module.css';

export default function SelectionCard({ name, logoUrl, href, metaText, variant = 'card' }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleClick = (e) => {
    if (!href || href === '#' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    startTransition(() => {
      router.push(href);
    });
  };

  const initials = name ? name.split(' ').map((n) => n[0]).join('').slice(0, 3) : '';

  if (variant === 'row') {
    return (
      <Link href={href} onClick={handleClick} className={styles.rowCard}>
        <div className={styles.rowLeft}>
          <div className={styles.rowIconWrapper}>
            {logoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={logoUrl} alt={`${name} logo`} className={styles.logo} loading="lazy" />
            ) : (
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M4 10h16M5 21V10m14 11V10M9 21v-7m6 7v-7M12 3l9 5H3l9-5z" />
              </svg>
            )}
          </div>
          <div className={styles.rowBody}>
            <h3 className={styles.rowTitle}>{name}</h3>
            {metaText && <p className={styles.rowMeta}>{metaText}</p>}
          </div>
        </div>
        {isPending ? (
          <div className="tiny-btn-spinner" aria-hidden="true" />
        ) : (
          <svg className={styles.rowChevron} fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        )}
        <style jsx>{`
          .tiny-btn-spinner {
            width: 16px;
            height: 16px;
            border: 2px solid var(--border-crisp);
            border-top-color: var(--accent-primary);
            border-radius: 50%;
            animation: spin 0.6s linear infinite;
            flex-shrink: 0;
          }
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </Link>
    );
  }

  return (
    <Link href={href} onClick={handleClick} className={styles.card} style={{ position: 'relative' }}>
      {isPending && (
        <div style={{ position: 'absolute', top: '10px', right: '10px', zIndex: 10 }}>
          <div className="tiny-btn-spinner"></div>
        </div>
      )}
      <div className={styles.logoWrapper}>
        {logoUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={logoUrl} alt={`${name} logo`} className={styles.logo} loading="lazy" />
        ) : (
          <span className={styles.placeholderLogo}>{initials}</span>
        )}
      </div>
      <h3 className={styles.name}>{name}</h3>
      {metaText && (
        <div className={styles.meta}>
          <span className={styles.metaBadge}>{metaText}</span>
        </div>
      )}
      <style jsx>{`
        .tiny-btn-spinner {
          width: 16px;
          height: 16px;
          border: 2px solid var(--border-crisp);
          border-top-color: var(--accent-primary);
          border-radius: 50%;
          animation: spin 0.6s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </Link>
  );
}
