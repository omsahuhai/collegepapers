import React from 'react';
import { redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../lib/admin/constants.js';
import { AI_READ_ROLES } from '../../../../lib/admin/ai-analytics-guards.js';
import { getAnalyticsConsoleForSession } from '../../../../lib/admin/ai-analytics-service.js';
import AnalyticsConsole from './AnalyticsConsole.jsx';

export const dynamic = 'force-dynamic';

export default async function AdminAnalyticsPage({ searchParams }) {
  const query = await searchParams;
  const session = await requireAdminSession({
    allowedRoles: AI_READ_ROLES,
  });

  const selectedGroupId =
    typeof query?.group === 'string' ? query.group : null;

  const consoleData = await getAnalyticsConsoleForSession(session, {
    selectedGroupId,
  });

  if (!consoleData.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return <AnalyticsConsole initialData={consoleData} />;
}
