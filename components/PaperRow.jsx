"use client";

import React, { useState } from 'react';
import styles from '../styles/components/paper.module.css';
import { paperArchiveTitle } from '../lib/paper-archive-state';
import { getAnswerBook } from '../lib/study-materials.mjs';
import { useBookmarks } from '../hooks/useBookmarks';
import { sharePaperLink } from '../lib/share.js';
import ExamIntelligenceModal from './ExamIntelligenceModal';
import { useLanguage } from './LanguageProvider';
import { formatBytesLocalized } from '../lib/i18n/translations';

function animateFlyToSaved(originEl) {
  if (typeof window === 'undefined' || !originEl) return;

  window.dispatchEvent(new Event('paperSavedFly'));

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || typeof originEl.animate !== 'function') {
    window.dispatchEvent(new Event('paperSavedLanded'));
    return;
  }

  const targets = Array.from(document.querySelectorAll('[data-saved-target="true"]'));
  const target = targets.find((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  if (!target) {
    window.dispatchEvent(new Event('paperSavedLanded'));
    return;
  }

  const startRect = originEl.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const headerEl = target.closest('header');
  const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
  const hiddenOffset = headerRect && headerRect.top < 0 ? -headerRect.top : 0;

  const startX = startRect.left + startRect.width / 2;
  const startY = startRect.top + startRect.height / 2;
  const endX = targetRect.left + targetRect.width / 2;
  const endY = targetRect.top + hiddenOffset + targetRect.height / 2;

  const dx = endX - startX;
  const dy = endY - startY;

  const flyer = document.createElement('div');
  flyer.setAttribute('aria-hidden', 'true');
  Object.assign(flyer.style, {
    position: 'fixed',
    left: `${startX - 18}px`,
    top: `${startY - 22}px`,
    width: '36px',
    height: '44px',
    borderRadius: '8px',
    background: 'var(--surface-card)',
    border: '1.5px solid var(--border-hover)',
    boxShadow: 'var(--shadow-glow)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
    zIndex: '99999',
    willChange: 'transform, opacity',
  });
  flyer.innerHTML =
    '<svg width="22" height="26" viewBox="0 0 22 26" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M3 2.5C3 1.67 3.67 1 4.5 1H14L20 7V23.5C20 24.33 19.33 25 18.5 25H4.5C3.67 25 3 24.33 3 23.5V2.5Z" fill="var(--tint-blue)" stroke="var(--text-accent)" stroke-width="1.6"/>' +
    '<path d="M14 1V7H20" stroke="var(--text-accent)" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M6.5 12.5H15.5M6.5 16.5H15.5M6.5 20.5H12" stroke="var(--text-accent)" stroke-width="1.6" stroke-linecap="round"/>' +
    '</svg>';

  document.body.appendChild(flyer);

  const midX = dx * 0.44;
  const midY = Math.min(dy * 0.44, -24) - 24;

  let finished = false;
  const cleanup = () => {
    if (finished) return;
    finished = true;
    flyer.remove();
    window.dispatchEvent(new Event('paperSavedLanded'));
  };

  const anim = flyer.animate(
    [
      { transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate3d(${midX}px, ${midY}px, 0) scale(1.14) rotate(-8deg)`, opacity: 0.96, offset: 0.42 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.32) rotate(8deg)`, opacity: 0.15 },
    ],
    {
      duration: 880,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );
  anim.onfinish = cleanup;
  setTimeout(cleanup, 1000);
}

export default function PaperRow({ paper, aiEnabled = false, highlighted = false }) {
  const { language, t } = useLanguage();
  const { isSaved, toggleSave } = useBookmarks();
  const [showShareToast, setShowShareToast] = useState(false);
  const [showIntelligence, setShowIntelligence] = useState(false);

  const downloadUrl = paper.download_url || `/api/download?id=${paper.id}&institution=${paper.institution_id}`;
  const saved = isSaved(paper.id);
  const answerBook = getAnswerBook(paper.id);

  const handleToggleSave = (e) => {
    if (!saved) {
      animateFlyToSaved(e.currentTarget);
    }
    toggleSave(paper);
  };

  const handleQuickShare = async () => {
    await sharePaperLink(paper, {
      onCopied: () => {
        setShowShareToast(true);
        setTimeout(() => setShowShareToast(false), 2500);
      },
    });
  };

  const formatBytes = (bytes) => {
    if (!bytes || bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <>
      <div
        className={styles.paperRow}
        style={
          highlighted
            ? {
                borderColor: 'var(--border-hover)',
                background: 'var(--card-selected-bg)',
                boxShadow: 'var(--shadow-glow)',
              }
            : undefined
        }
      >
        <div className={styles.details}>
          <h3 className={styles.subjectName}>{paper.paper_variant === 'atkt' && <span className={styles.atktBadge}>ATKT</span>}{paperArchiveTitle(paper)}</h3>
          <div className={styles.metaContainer}>
            {paper.subject_code && <span className={styles.codeBadge}>{paper.subject_code}</span>}
            {answerBook && <span className={styles.metaTag}>{answerBook.examCode}</span>}
            {paper.file_size_bytes > 0 && (
              <span className={styles.metaTag}>{formatBytesLocalized(paper.file_size_bytes, language)}</span>
            )}
          </div>
        </div>

        <div className={styles.actionsGroup}>
          <button
            type="button"
            className={`${styles.actionBtn} ${saved ? styles.savedBtnActive : ''}`}
            onClick={handleToggleSave}
            title={saved ? t('paper.removeSaveTitle') : t('paper.saveTitle')}
            aria-label={saved ? t('paper.removeSaveAria') : t('paper.saveAria')}
          >
            <svg width="17" height="17" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
            </svg>
            <span>{saved ? t('paper.savedLabel') : t('paper.saveLabel')}</span>
          </button>

          {aiEnabled && <button
            type="button"
            className={styles.iconBtn}
            onClick={() => setShowIntelligence(true)}
            title={t('paper.aiTitle')}
            aria-label={t('paper.aiTitle')}
            style={{
              color: 'var(--accent-cyan)',
              fontWeight: 800,
              fontSize: '0.85rem',
              fontFamily: 'var(--font-display)',
              letterSpacing: '0.03em',
            }}
          >
            {t('paper.aiLabel')}
          </button>}

          <button
            type="button"
            className={styles.actionBtn}
            onClick={handleQuickShare}
            title={t('paper.shareTitle')}
            aria-label={t('paper.shareAria')}
          >
            <svg width="17" height="17" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            <span>{t('paper.shareLabel')}</span>
          </button>

          <a href={downloadUrl} className={styles.downloadButton} download>
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {t(answerBook ? 'paper.questionPaper' : 'paper.download')}
          </a>
          {answerBook && (
            <a href={answerBook.href} className={`${styles.downloadButton} ${styles.answerBook}`} download>
              {t('paper.answerBook')}
            </a>
          )}
        </div>
      </div>

      {showShareToast && (
        <div style={{
          position: 'fixed',
          bottom: '1.5rem',
          right: '1.5rem',
          background: 'var(--accent-emerald)',
          color: 'var(--on-accent)',
          padding: '0.65rem 1.25rem',
          borderRadius: '9999px',
          fontWeight: 600,
          fontSize: '0.88rem',
          boxShadow: 'var(--shadow-vault)',
          zIndex: 100000,
          animation: 'fadeIn 0.25s ease-out'
        }}>
          {t('paper.shareCopied')}
        </div>
      )}
      
      {showIntelligence && (
        <ExamIntelligenceModal paper={paper} onClose={() => setShowIntelligence(false)} />
      )}
    </>
  );
}
