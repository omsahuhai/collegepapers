import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../lib/admin/constants.js';
import { AI_READ_ROLES } from '../../../../lib/admin/ai-analytics-guards.js';
import { getAnalyticsConsoleForSession } from '../../../../lib/admin/ai-analytics-service.js';
import AnalyticsConsole from './AnalyticsConsole.jsx';
import UsageAnalytics from './UsageAnalytics.jsx';
import { getAdminDashboardForSession } from '../../../../lib/admin/dashboard-service.js';
import styles from '../../../../styles/admin/admin.module.css';

export const dynamic = 'force-dynamic';

export default async function AdminAnalyticsPage({ searchParams }) {
  const query = await searchParams;
  const session = await requireAdminSession({
    allowedRoles: AI_READ_ROLES,
  });

  const isUsage = query?.view === 'usage';
  if (isUsage) {
    const dashboard = await getAdminDashboardForSession(session);
    if (!dashboard.allowed) redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
    return (
      <div className={styles.workspaceStack}>
        <nav className={styles.tabBar} aria-label="Analytics sections">
          <Link href="/admin/analytics?view=usage" className={styles.tabBtn} aria-current="page">Usage analytics</Link>
          <Link href="/admin/analytics" className={styles.tabBtn}>AI comparisons</Link>
        </nav>
        <UsageAnalytics initialData={dashboard} />
      </div>
    );
  }

  const selectedGroupId =
    typeof query?.group === 'string' ? query.group : null;

  const consoleData = await getAnalyticsConsoleForSession(session, {
    selectedGroupId,
  });

  if (!consoleData.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return (
    <div className={styles.workspaceStack}>
      <nav className={styles.tabBar} aria-label="Analytics sections">
        <Link href="/admin/analytics?view=usage" className={styles.tabBtn}>Usage analytics</Link>
        <Link href="/admin/analytics" className={styles.tabBtn} aria-current="page">AI comparisons</Link>
      </nav>
      <AnalyticsConsole initialData={consoleData} />
    </div>
  );
}
