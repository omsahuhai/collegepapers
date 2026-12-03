import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest, VALID_ADMIN_ROLES } from '../../../../lib/admin/constants.js';
import { requireApiAdminSession } from '../../../../lib/admin/session.js';
import {
  inviteAdmin,
  listAdminsAndInstitutions,
} from '../../../../lib/admin/roles-service.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const InviteAdminSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  role: z.enum(VALID_ADMIN_ROLES),
  institution_id: z.string().uuid().nullable().optional(),
  confirm_super_admin: z.boolean().optional(),
  confirmation_phrase: z.string().optional(),
});

export async function GET(request) {
  try {
    const auth = await requireApiAdminSession(request, {
      allowedRoles: ['super_admin'],
    });
    if (auth.error) return auth.error;

    const payload = await listAdminsAndInstitutions();
    return NextResponse.json({
      ok: true,
      currentUserId: auth.userId,
      ...payload,
    });
  } catch (err) {
    console.error('GET /api/admin/roles error:', err);
    return NextResponse.json(
      { error: 'Failed to load administrators.' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    if (!isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: 'Cross-origin requests are forbidden.' },
        { status: 403 }
      );
    }

    const auth = await requireApiAdminSession(request, {
      allowedRoles: ['super_admin'],
    });
    if (auth.error) return auth.error;

    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const parsed = InviteAdminSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid invitation payload.' },
        { status: 400 }
      );
    }

    const result = await inviteAdmin({
      actorUserId: auth.userId,
      email: parsed.data.email,
      role: parsed.data.role,
      institutionId: parsed.data.institution_id || null,
      confirmSuperAdmin: parsed.data.confirm_super_admin === true,
      confirmationPhrase: parsed.data.confirmation_phrase || '',
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        ok: true,
        admin: result.admin,
        temporaryPassword: result.temporaryPassword,
        accountCreated: result.accountCreated,
      },
      { status: result.status }
    );
  } catch (err) {
    console.error('POST /api/admin/roles error:', err);
    return NextResponse.json(
      { error: 'Internal server error inviting admin.' },
      { status: 500 }
    );
  }
}
