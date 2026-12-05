'use client';

import React from 'react';
import styles from '../../../../styles/admin/admin.module.css';

export function WizardStepper({ steps, activeStep }) {
  return (
    <div className={styles.wizardStepper} role="list">
      {steps.map((title, idx) => {
        const stepNumber = idx + 1;
        const isActive = stepNumber === activeStep;
        const isDone = stepNumber < activeStep;
        const itemClass = isActive
          ? `${styles.wizardStepItem} ${styles.wizardStepActive}`
          : isDone
            ? `${styles.wizardStepItem} ${styles.wizardStepDone}`
            : styles.wizardStepItem;

        return (
          <div key={title} className={itemClass} role="listitem">
            <span className={styles.wizardStepNumber}>{isDone ? '✓' : stepNumber}</span>
            <span>{title}</span>
          </div>
        );
      })}
    </div>
  );
}

export function DiffReviewList({ rows = [] }) {
  const changed = rows.filter((r) => r.changed);
  if (changed.length === 0) {
    return (
      <div className={styles.infoBanner}>
        <div className={styles.infoBannerTitle}>No Pending Changes</div>
        <p className={styles.infoBannerText}>Go back to modify one or more fields first.</p>
      </div>
    );
  }

  return (
    <div className={styles.diffGrid}>
      {changed.map((row) => (
        <div key={row.key} className={`${styles.diffRow} ${styles.diffRowChanged}`}>
          <span className={styles.diffField}>{row.label}</span>
          <span className={styles.diffBefore}>{row.beforeDisplay}</span>
          <span aria-hidden="true">→</span>
          <span className={styles.diffAfter}>{row.afterDisplay}</span>
        </div>
      ))}
    </div>
  );
}
