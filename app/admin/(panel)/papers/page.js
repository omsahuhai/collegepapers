import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import AdminPlaceholder from '../AdminPlaceholder';

export const dynamic = 'force-dynamic';

export default async function AdminPapersPage() {
  await requireAdminSession();

  return (
    <AdminPlaceholder
      title="Papers"
      phaseLabel="Task 8.3"
      summary="Question paper operations are coming soon. This workspace will provide PDF upload finalization, publish/unpublish controls, and D1a-enforced institution visibility overrides."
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
