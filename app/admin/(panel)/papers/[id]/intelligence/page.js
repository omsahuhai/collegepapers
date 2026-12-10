import React from 'react';
import { notFound, redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../../../lib/admin/session.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../../../lib/admin/constants.js';
import { AI_READ_ROLES } from '../../../../../../lib/admin/ai-analytics-guards.js';
import { getPaperIntelligenceDetailForSession } from '../../../../../../lib/admin/ai-analytics-service.js';
import PaperIntelligenceViewer from './PaperIntelligenceViewer.jsx';

export const dynamic = 'force-dynamic';

export default async function PaperIntelligencePage({ params }) {
  const session = await requireAdminSession({
    allowedRoles: AI_READ_ROLES,
  });

  const detail = await getPaperIntelligenceDetailForSession(session, (await params)?.id);

  if (!detail.allowed) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  if (!detail.found) {
    notFound();
  }

  return <PaperIntelligenceViewer initialData={detail} />;
}
