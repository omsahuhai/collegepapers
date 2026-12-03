import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import AdminPlaceholder from '../AdminPlaceholder';

export const dynamic = 'force-dynamic';

export default async function AdminInstitutionsPage() {
  await requireAdminSession();

  return (
    <AdminPlaceholder
      title="Institutions & Structure"
      phaseLabel="Task 8.2"
      summary="Structured academic hierarchy management is coming soon. This module will wire directly to the server-validated /api/admin/* catalogue endpoints with role scoping and audit logging."
      plannedItems={[
        {
          title: 'Institutions & Affiliations',
          description: 'Manage universities, affiliated/autonomous colleges, and time-bounded relationships.',
        },
        {
          title: 'Programs, Schemes & Subjects',
          description: 'Maintain authority-owned schemes, shared scheme subjects, and local college electives.',
        },
        {
          title: 'Offerings & Assessment Types',
          description: 'Configure course offerings, batch-range scheme adoptions, and internal assessment types.',
        },
      ]}
    />
  );
}
