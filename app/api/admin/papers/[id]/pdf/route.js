import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '@/lib/admin/session.js';
import {
  canRoleManageInstitutionPaper,
  PAPER_MANAGEMENT_ROLES,
} from '@/lib/admin/paper-guards.js';
import { UUID_REGEX } from '@/lib/admin-auth.js';
import { supabase } from '@/lib/supabase.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/admin/papers/[id]/pdf
 * Admin-only signed Storage URL redirect to view/download the uploaded PDF directly
 * (works for both draft and published papers, strictly scoped to authorized institution roles).
 */
export async function GET(request, { params }) {
  const auth = await requireApiAdminSession(request, {
    allowedRoles: PAPER_MANAGEMENT_ROLES,
  });
  if (auth.error) {
    return auth.error;
  }

  const paperId = (await params)?.id;
  if (!paperId || !UUID_REGEX.test(paperId)) {
    return NextResponse.json({ error: 'Invalid paper ID.' }, { status: 400 });
  }

  const { data: paper, error } = await supabase
    .from('papers')
    .select('id, conducting_institution_id, storage_bucket, storage_path, original_filename, mime_type')
    .eq('id', paperId)
    .maybeSingle();

  if (error || !paper) {
    return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
  }

  if (!canRoleManageInstitutionPaper(auth, paper.conducting_institution_id)) {
    return NextResponse.json(
      { error: 'Forbidden: You do not have permission to view PDFs for this institution.' },
      { status: 403 }
    );
  }

  if (!paper.storage_path || paper.storage_bucket !== 'papers') {
    return NextResponse.json({ error: 'Paper file is not available in Storage.' }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const wantDownload = searchParams.get('download') === '1';

  const { data: signed, error: signedErr } = await supabase.storage
    .from('papers')
    .createSignedUrl(
      paper.storage_path,
      60,
      wantDownload && paper.original_filename ? { download: paper.original_filename } : undefined
    );

  if (signedErr || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Unable to generate signed PDF link.' }, { status: 503 });
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 302,
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
