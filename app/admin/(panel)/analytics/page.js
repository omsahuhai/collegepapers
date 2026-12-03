import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import AdminPlaceholder from '../AdminPlaceholder';

export const dynamic = 'force-dynamic';

export default async function AdminAnalyticsPage() {
  await requireAdminSession({ allowedRoles: ['super_admin'] });

  return (
    <AdminPlaceholder
      title="Analytics"
      phaseLabel="Task 8.5"
      summary="Platform analytics and audit reporting are coming soon. This view will aggregate paper coverage, download trends, and recent administrative audit_logs entries."
      plannedItems={[
        {
          title: 'Catalogue Coverage',
          description: 'Track published paper counts across universities, offerings, semesters, and schemes.',
        },
        {
          title: 'Download & Usage Signals',
          description: 'Inspect aggregated download counts and Assistant usage summaries.',
        },
        {
          title: 'Audit Trail Viewer',
          description: 'Read-only inspection of append-only audit_logs entries for accountability.',
        },
      ]}
    />
  );
}
