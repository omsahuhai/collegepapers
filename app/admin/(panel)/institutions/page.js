import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import AdminPlaceholder from '../AdminPlaceholder';

export const dynamic = 'force-dynamic';

export default async function AdminInstitutionsPage() {
  const session = await requireAdminSession({
    allowedRoles: ['super_admin', 'institution_admin'],
  });

  const summary =
    session.role === 'super_admin'
      ? 'Structured academic hierarchy management is coming soon. As super_admin, you will manage all universities, colleges, shared schemes, and offerings.'
      : `Structured academic hierarchy management is coming soon. Your view will be restricted strictly to offerings, scheme adoptions, local electives, and assessment types belonging to ${session.institution?.name || 'your assigned institution'}.`;

  return (
    <AdminPlaceholder
      title="Institutions & Structure"
      phaseLabel="Task 8.3"
      summary={summary}
      institution={session.institution}
      plannedItems={[
        {
          title: 'Institutions & Affiliations',
          description:
            session.role === 'super_admin'
              ? 'Manage universities, affiliated/autonomous colleges, and time-bounded relationships.'
              : 'Read-only view of your assigned institution profile and affiliation history.',
        },
        {
          title: 'Schemes & Subjects',
          description:
            session.role === 'super_admin'
              ? 'Maintain authority-owned schemes, shared scheme subjects, and local college electives.'
              : 'Register local elective subjects for your institution offerings while referencing shared university schemes.',
        },
        {
          title: 'Offerings & Assessment Types',
          description:
            'Configure course offerings, batch-range scheme adoptions, and internal assessment types.',
        },
      ]}
    />
  );
}
