import { NextResponse } from 'next/server';
import { supabase } from '../../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../../lib/admin/audit.js';
import { isSameOriginRequest } from '../../../../../lib/admin/constants.js';
import { requireApiAdminSession } from '../../../../../lib/admin/session.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/account/revoke-other-sessions
 * Signs the authenticated administrator out of all OTHER devices/sessions via
 * Supabase Auth admin signOut(jwt, 'others'), preserving the current active session,
 * and records an append-only audit entry.
 */
export async function POST(request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: 'Cross-origin requests are forbidden.' },
        { status: 403 }
      );
    }

    const auth = await requireApiAdminSession(request);
    if (auth.error) return auth.error;

    if (!auth.accessToken) {
      return NextResponse.json(
        { error: 'Active session token unavailable.' },
        { status: 401 }
      );
    }

    const { error: signOutErr } = await supabase.auth.admin.signOut(
      auth.accessToken,
      'others'
    );
    if (signOutErr) {
      return NextResponse.json(
        { error: `Failed revoking other sessions: ${signOutErr.message}` },
        { status: 500 }
      );
    }

    await writeAdminAuditLog({
      actorUserId: auth.userId,
      institutionId: auth.institutionId,
      action: 'ADMIN_OTHER_SESSIONS_REVOKED',
      entityType: 'admin_roles',
      entityId: auth.roles[0]?.id || null,
      beforeData: {
        scope: 'all_active_devices',
      },
      afterData: {
        scope: 'other_devices_revoked',
        current_session_preserved: true,
      },
    });

    return NextResponse.json({
      ok: true,
      message: 'Signed out of all other devices. Your current session remains active.',
    });
  } catch (err) {
    console.error('POST /api/admin/account/revoke-other-sessions error:', err);
    return NextResponse.json(
      { error: 'Internal server error revoking other sessions.' },
      { status: 500 }
    );
  }
}
