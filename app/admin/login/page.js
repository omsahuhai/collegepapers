import React from 'react';
import ThemeToggle from '../../../components/ThemeToggle';
import { sanitizeAdminRedirectPath } from '../../../lib/admin/constants.js';
import styles from '../../../styles/admin/admin.module.css';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({ searchParams }) {
  const query = await searchParams;
  const nextPath = sanitizeAdminRedirectPath(query?.next);
  const errorCode = query?.error;
  const initialError =
    errorCode === 'not_authorized'
      ? 'Not authorized. Your account is not listed in admin_roles.'
      : '';

  return (
    <main className={`${styles.authViewport} animate-fade-in`}>
      <div className={styles.authTopUtility}>
        <ThemeToggle />
      </div>
      <LoginForm nextPath={nextPath} initialError={initialError} />
    </main>
  );
}
