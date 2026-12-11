import React from 'react';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { AI_READ_ROLES } from '../../../../lib/admin/ai-analytics-guards.js';
import {
  getAiPipelineDashboardForSession,
  getAnalyticsConsoleForSession,
} from '../../../../lib/admin/ai-analytics-service.js';
import AiManagementWorkspace from './AiManagementWorkspace.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminAiManagementPage({ searchParams }) {
  const query = await searchParams;
  const session = await requireAdminSession({
    allowedRoles: AI_READ_ROLES,
  });

  const selectedGroupId =
    typeof query?.group === 'string' ? query.group : null;
  const initialTab =
    query?.tab === 'analytics' || selectedGroupId ? 'analytics' : 'pipeline';

  const [pipelineData, analyticsData] = await Promise.all([
    getAiPipelineDashboardForSession(session),
    getAnalyticsConsoleForSession(session, { selectedGroupId }),
  ]);

  if (!pipelineData.allowed || !analyticsData.allowed) {
    throw new Error(pipelineData.error || analyticsData.error || 'Failed loading AI Management workspace.');
  }

  return (
    <AiManagementWorkspace
      initialPipelineData={pipelineData}
      initialAnalyticsData={analyticsData}
      initialTab={initialTab}
    />
  );
}
