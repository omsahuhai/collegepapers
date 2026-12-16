import React from 'react';
import Link from 'next/link';
import styles from '../styles/components/footer.module.css';

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.notice}>
          Unofficial · Student-built. CollegePapers is an independent project and is not affiliated with PRSU or any university. Papers are collected by students after exams. Built by Om Sahu.
        </p>
        <nav className={styles.links} aria-label="Footer navigation">
          <Link href="/" className={styles.link}>
            Home
          </Link>
          <Link href="/institutions" className={styles.link}>
            Institutions
          </Link>
          <Link href="/programs" className={styles.link}>
            Programs
          </Link>
          <Link href="/about" className={styles.link}>
            About
          </Link>
          <a href="mailto:praveensahukwd0@gmail.com" className={styles.link}>
            praveensahukwd0@gmail.com
          </a>
        </nav>
      </div>
    </footer>
  );
}
