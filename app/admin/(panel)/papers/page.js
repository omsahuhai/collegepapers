import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import AdminPlaceholder from '../AdminPlaceholder';

export const dynamic = 'force-dynamic';

export default async function AdminPapersPage() {
  const session = await requireAdminSession({
    allowedRoles: ['super_admin', 'institution_admin', 'paper_editor'],
  });

  const summary =
    session.role === 'super_admin'
      ? 'Question paper operations are coming soon. As super_admin, you will manage PDF upload finalization, publish/unpublish controls, and D1a-enforced visibility overrides across institutions.'
      : `Question paper operations are coming soon. Your workspace will remain isolated strictly to papers conducted by ${session.institution?.name || 'your assigned institution'}.`;

  return (
    <AdminPlaceholder
      title="Papers"
      phaseLabel="Task 8.4"
      summary={summary}
      institution={session.institution}
      plannedItems={[
        {
          title: 'Signed Upload Pipeline',
          description: 'Create draft upload intents, verify PDF checksums, and finalize canonical storage paths.',
        },
        {
          title: 'Publish & Unpublish',
          description: 'Publish verified drafts (auto-enqueuing AI extraction) or unpublish active papers cleanly.',
        },
        {
          title: 'Visibility Overrides',
          description: 'Manage explicit include/exclude rules while preserving D1a isolation for internal exams.',
        },
      ]}
    />
  );
}
