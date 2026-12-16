import React from 'react';
import styles from '../styles/components/footer.module.css';

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.copyright}>
          © {new Date().getFullYear()} CollegePapers. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
