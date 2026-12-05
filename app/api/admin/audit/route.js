import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import { AUDIT_VIEW_ROLES } from '../../../../lib/admin/system-guards.js';
import { listAuditLogsForSession } from '../../../../lib/admin/audit-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/audit
 * Role-scoped, read-only, server-redacted audit log viewer with keyset pagination.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: AUDIT_VIEW_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const result = await listAuditLogsForSession(auth, {
      from: searchParams.get('from') || '',
      to: searchParams.get('to') || '',
      actorUserId: searchParams.get('actor_user_id') || '',
      institutionId: searchParams.get('institution_id') || '',
      action: searchParams.get('action') || '',
      entityType: searchParams.get('entity_type') || '',
      cursor: searchParams.get('cursor') || '',
      limit: searchParams.get('limit') || '',
    });

    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/audit:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
