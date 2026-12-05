import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../../lib/admin/session.js';
import { AUDIT_EXPORT_ROLES } from '../../../../../lib/admin/system-guards.js';
import { exportAuditLogsCsvForSession } from '../../../../../lib/admin/audit-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/admin/audit/export
 * super_admin-only capped CSV export (max 5,000 rows) applying identical redaction
 * and audit-logging the export action itself.
 */
export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: AUDIT_EXPORT_ROLES,
    });
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const result = await exportAuditLogsCsvForSession(
      auth,
      {
        from: searchParams.get('from') || '',
        to: searchParams.get('to') || '',
        actorUserId: searchParams.get('actor_user_id') || '',
        institutionId: searchParams.get('institution_id') || '',
        action: searchParams.get('action') || '',
        entityType: searchParams.get('entity_type') || '',
      },
      auth.userId
    );

    if (!result.allowed) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 403 }
      );
    }

    const timestampTag = new Date().toISOString().slice(0, 10);
    return new NextResponse(result.csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="collegepapers-audit-logs-${timestampTag}.csv"`,
        'X-Audit-Export-Count': String(result.exportedCount),
        'X-Audit-Export-Truncated': result.truncated ? 'true' : 'false',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err) {
    console.error('Unhandled error in GET /api/admin/audit/export:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
