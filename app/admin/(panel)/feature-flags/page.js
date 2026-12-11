import React from 'react';
import { requireAdminSession } from '@/lib/admin/session.js';
import FeatureFlagsView from './FeatureFlagsView.jsx';

export const dynamic = 'force-dynamic';

export default async function FeatureFlagsPage() {
  await requireAdminSession({ allowedRoles: ['super_admin'] });
  return <FeatureFlagsView />;
}
