import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { AI_READ_ROLES } from '../../../../lib/admin/ai-analytics-guards.js';
import { getAiPipelineDashboardForSession } from '../../../../lib/admin/ai-analytics-service.js';
import AiPipelineDashboard from './AiPipelineDashboard.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminAiPipelinePage() {
  const session = await requireAdminSession({
    allowedRoles: AI_READ_ROLES,
  });

  const dashboardData = await getAiPipelineDashboardForSession(session);
  if (!dashboardData.allowed) {
    throw new Error(dashboardData.error || 'Failed loading AI Pipeline dashboard.');
  }

  return <AiPipelineDashboard initialData={dashboardData} />;
}
