import React from 'react';
import ThemeToggle from '../../../components/ThemeToggle';
import { requireAdminSession } from '../../../lib/admin/session.js';
import styles from '../../../styles/admin/admin.module.css';
import ChangePasswordForm from './ChangePasswordForm';

export const dynamic = 'force-dynamic';

export default async function AdminChangePasswordPage() {
  const session = await requireAdminSession({
    allowPendingPasswordChange: true,
  });

  return (
    <main className={`${styles.authViewport} animate-fade-in`}>
      <div className={styles.authTopUtility}>
        <ThemeToggle />
      </div>
      <ChangePasswordForm
        email={session.email}
        mustChangePassword={session.mustChangePassword}
      />
    </main>
  );
}
