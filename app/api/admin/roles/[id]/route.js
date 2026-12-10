import { NextResponse } from 'next/server';
import { z } from 'zod';
import { VALID_ADMIN_ROLES } from '../../../../../lib/admin/constants.js';
import { requireApiAdminSession } from '../../../../../lib/admin/session.js';
import { updateAdminRoleAssignment } from '../../../../../lib/admin/roles-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PatchAdminSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update_role'),
    role: z.enum(VALID_ADMIN_ROLES),
    institution_id: z.string().uuid().nullable().optional(),
    confirm_super_admin: z.boolean().optional(),
    confirmation_phrase: z.string().optional(),
  }),
  z.object({ action: z.literal('revoke') }),
  z.object({ action: z.literal('reactivate') }),
  z.object({ action: z.literal('reset_password') }),
]);

export async function PATCH(request, { params }) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: ['super_admin'],
    });
    if (auth.error) return auth.error;

    const roleId = (await params)?.id;
    if (!roleId || !UUID_REGEX.test(roleId)) {
      return NextResponse.json(
        { error: 'Valid admin role ID is required.' },
        { status: 400 }
      );
    }

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const parsed = PatchAdminSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload.' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const result = await updateAdminRoleAssignment({
      actorUserId: auth.userId,
      roleId,
      action: data.action,
      role: data.action === 'update_role' ? data.role : null,
      institutionId:
        data.action === 'update_role' ? data.institution_id || null : null,
      confirmSuperAdmin:
        data.action === 'update_role' ? data.confirm_super_admin === true : false,
      confirmationPhrase:
        data.action === 'update_role' ? data.confirmation_phrase || '' : '',
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        ok: true,
        admin: result.admin,
        ...(result.temporaryPassword
          ? { temporaryPassword: result.temporaryPassword }
          : {}),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('PATCH /api/admin/roles/[id] error:', err);
    return NextResponse.json(
      { error: 'Internal server error updating admin role.' },
      { status: 500 }
    );
  }
}
