import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import AdminPlaceholder from '../AdminPlaceholder';

export const dynamic = 'force-dynamic';

export default async function AdminAiPipelinePage() {
  await requireAdminSession({ allowedRoles: ['super_admin'] });

  return (
    <AdminPlaceholder
      title="AI Pipeline"
      phaseLabel="Task 8.5"
      summary="AI queue observability and quota controls are coming soon. This section will expose server-validated inspection of paper_processing_jobs, dead-letter retries, and daily Gemini token budgets."
      plannedItems={[
        {
          title: 'Queue Health & Retries',
          description: 'Inspect pending, processing, completed, and dead-letter extraction or historian jobs.',
        },
        {
          title: 'Manual Backfill & Reprocess',
          description: 'Trigger safe, server-authorized enqueueing for published papers without manual SQL.',
        },
        {
          title: 'Token Budget & Quotas',
          description: 'Monitor ai_provider_budget_daily spend and anonymous/authenticated daily quota usage.',
        },
      ]}
    />
  );
}
