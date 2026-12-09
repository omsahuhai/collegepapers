import { NextResponse } from 'next/server';
import { supabase } from '../../../../../lib/supabase.js';
import { writeAdminAuditLog } from '../../../../../lib/admin/audit.js';
import {
  MAX_INSTITUTION_LOGO_BYTES,
  validateInstitutionLogoBuffer,
} from '../../../../../lib/admin/institution-logo-guards.js';
import {
  removeManagedInstitutionLogoByUrl,
  replaceInstitutionLogoWithRollback,
} from '../../../../../lib/admin/institution-logo-storage.js';
import {
  mapDatabaseError,
  requireSuperAdmin,
  UUID_REGEX,
} from '../../../../../lib/admin-auth.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/admin/institutions/logo
 * Uploads a raw (uncompressed, unmodified) PNG/JPEG/WebP institution logo <= 51,200 bytes
 * to `institution-logos`, updates institutions.logo_url, cleans up prior managed logo,
 * and writes INSTITUTION_LOGO_UPDATED audit log. Restricted to super_admin.
 */
export async function POST(request) {
  try {
    const auth = await requireSuperAdmin(request);
    if (auth.error) return auth.error;
    const { userId } = auth;

    let formData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: 'Invalid multipart/form-data request body.' },
        { status: 400 }
      );
    }

    const rawInstId = formData.get('institution_id');
    const institutionId = typeof rawInstId === 'string' ? rawInstId.trim() : '';
    if (!institutionId || !UUID_REGEX.test(institutionId)) {
      return NextResponse.json(
        { error: "Field 'institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const file = formData.get('file');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json(
        { error: "Field 'file' is required and must be an uploaded image file." },
        { status: 400 }
      );
    }

    if (typeof file.size === 'number') {
      if (file.size === 0) {
        return NextResponse.json(
          { error: 'Uploaded logo file is empty (0 bytes).' },
          { status: 400 }
        );
      }
      if (file.size > MAX_INSTITUTION_LOGO_BYTES) {
        return NextResponse.json(
          {
            error:
              'Logo file exceeds the strict 50 KiB (51,200 bytes) maximum without compression.',
          },
          { status: 400 }
        );
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateInstitutionLogoBuffer({
      bytes: buffer,
      declaredMimeType: file.type || '',
      maxBytes: MAX_INSTITUTION_LOGO_BYTES,
    });

    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: validation.status || 400 }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('institutions')
      .select('*')
      .eq('id', institutionId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query institution.' }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: 'Institution not found.' }, { status: 404 });
    }

    let result;
    try {
      result = await replaceInstitutionLogoWithRollback({
        existing,
        buffer,
        mimeType: validation.mimeType,
        ext: validation.ext,
      });
    } catch (storageErr) {
      console.error('Institution logo upload failed:', storageErr);
      return NextResponse.json(
        { error: storageErr?.message || 'Failed uploading institution logo.' },
        { status: 500 }
      );
    }

    if (!result.ok) {
      const mapped = mapDatabaseError(result.error);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: existing.id,
      action: 'INSTITUTION_LOGO_UPDATED',
      entityType: 'institutions',
      entityId: existing.id,
      beforeData: existing,
      afterData: result.data,
    });

    return NextResponse.json(
      {
        success: true,
        data: result.data,
        logo: {
          object_path: result.objectPath,
          public_url: result.publicUrl,
          mime_type: validation.mimeType,
          size_bytes: buffer.length,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('Unhandled error in POST /api/admin/institutions/logo:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/institutions/logo?institution_id=<uuid>
 * Clears institutions.logo_url = null, best-effort removes prior managed object
 * from `institution-logos`, and writes INSTITUTION_LOGO_REMOVED audit log.
 * Restricted to super_admin.
 */
export async function DELETE(request) {
  try {
    const auth = await requireSuperAdmin(request);
    if (auth.error) return auth.error;
    const { userId } = auth;

    const { searchParams } = new URL(request.url);
    let body = {};
    try {
      body = await request.json();
    } catch {
      // Allow query-parameter DELETE without request body (proxy-safe)
    }

    const rawInstId = searchParams.get('institution_id') ?? body?.institution_id ?? '';
    const institutionId = typeof rawInstId === 'string' ? rawInstId.trim() : '';
    if (!institutionId || !UUID_REGEX.test(institutionId)) {
      return NextResponse.json(
        { error: "Parameter 'institution_id' is required and must be a valid UUID." },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('institutions')
      .select('*')
      .eq('id', institutionId)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: 'Failed to query institution.' }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: 'Institution not found.' }, { status: 404 });
    }

    if (!existing.logo_url) {
      return NextResponse.json(
        {
          success: true,
          data: existing,
          removed_storage_object: false,
        },
        { status: 200 }
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from('institutions')
      .update({ logo_url: null })
      .eq('id', existing.id)
      .select('*')
      .single();

    if (updateErr) {
      const mapped = mapDatabaseError(updateErr);
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    const cleanup = await removeManagedInstitutionLogoByUrl(existing.logo_url);

    await writeAdminAuditLog({
      actorUserId: userId,
      institutionId: existing.id,
      action: 'INSTITUTION_LOGO_REMOVED',
      entityType: 'institutions',
      entityId: existing.id,
      beforeData: existing,
      afterData: updated,
    });

    return NextResponse.json(
      {
        success: true,
        data: updated,
        removed_storage_object: Boolean(cleanup.removed),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('Unhandled error in DELETE /api/admin/institutions/logo:', err);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
