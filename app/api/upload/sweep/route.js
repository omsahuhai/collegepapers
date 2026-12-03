import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import { sweepOrphanedIncoming, writeAuditLog } from '../../../../lib/papers-storage.js';
import { extractAdminUserId } from '../intent/route.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/upload/sweep
 * Sweeps orphaned objects in incoming/ storage bucket.
 * Restricted to super_admin only.
 * Accepts { dry_run?: boolean, older_than_minutes?: number }
 * Defaults to dry_run: true.
 */
export async function POST(request) {
  try {
    const userId = await extractAdminUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token.' },
        { status: 401 }
      );
    }

    // Verify super_admin role
    const { data: roles, error: roleErr } = await supabase
      .from('admin_roles')
      .select('role')
      .eq('user_id', userId)
      .eq('role', 'super_admin')
      .eq('is_active', true);

    if (roleErr || !roles || roles.length === 0) {
      return NextResponse.json(
        { error: 'Forbidden: only super_admin can trigger storage sweeps.' },
        { status: 403 }
      );
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      // Body is optional, defaults will apply
    }

    const dryRun = body.dry_run !== false; // defaults to true
    const olderThanMinutes = typeof body.older_than_minutes === 'number' && body.older_than_minutes >= 0
      ? body.older_than_minutes
      : 60;

    const result = await sweepOrphanedIncoming({ dryRun, olderThanMinutes });

    if (!dryRun && result.orphans_found > 0) {
      await writeAuditLog({
        actorUserId: userId,
        institutionId: null,
        action: 'STORAGE_INCOMING_SWEEP',
        entityId: null,
        afterData: result,
      });
    }

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (err) {
    console.error('Sweep route exception:', err);
    return NextResponse.json({ error: 'Internal server error during sweep.' }, { status: 500 });
  }
}
