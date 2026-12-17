"use client";

import React, { useEffect } from 'react';
import { useLanguage } from './LanguageProvider';

export default function ExamIntelligenceModal({ paper, onClose }) {
  const { t } = useLanguage();
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!paper) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-coming-soon-title"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'var(--surface-backdrop)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        zIndex: 100000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        animation: 'fadeIn 0.2s ease-out',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--surface-card)',
          borderRadius: '24px',
          width: '100%',
          maxWidth: '480px',
          boxShadow: 'var(--shadow-vault)',
          border: '2px solid var(--border-crisp)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border-crisp)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'var(--surface-elevated)',
          }}
        >
          <div>
            <h3
              id="ai-coming-soon-title"
              style={{
                margin: 0,
                fontSize: '1.15rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                color: 'var(--text-primary)',
              }}
            >
              <svg width="20" height="20" fill="none" stroke="var(--accent-cyan)" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              {t('aiModal.title')}
            </h3>
            {(paper.subject_name || paper.examination_session) && (
              <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {[paper.subject_name, paper.examination_session].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('aiModal.closeAria')}
            style={{
              background: 'var(--surface-card)',
              border: '1px solid var(--border-crisp)',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              padding: '0.45rem',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Coming Soon Body */}
        <div
          style={{
            padding: '2.25rem 1.75rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              background: 'var(--tint-blue)',
              border: '1px solid var(--border-highlight)',
              color: 'var(--accent-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="28" height="28" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: '1.08rem',
              fontWeight: 600,
              lineHeight: 1.5,
              color: 'var(--text-primary)',
              maxWidth: '34ch',
            }}
          >
            {t('aiModal.comingSoonLine1')}
            <br />
            {t('aiModal.comingSoonLine2')}
          </p>

          <button
            type="button"
            onClick={onClose}
            style={{
              marginTop: '0.5rem',
              padding: '0.65rem 1.5rem',
              borderRadius: '12px',
              border: '2px solid var(--border-crisp)',
              background: 'var(--surface-elevated)',
              color: 'var(--text-primary)',
              fontWeight: 700,
              fontSize: '0.9rem',
              cursor: 'pointer',
            }}
          >
            {t('aiModal.gotIt')}
          </button>
        </div>
      </div>
    </div>
  );
}
