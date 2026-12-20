import { NextResponse } from 'next/server';
import { requireApiAdminSession } from '../../../../../../lib/admin/session.js';
import { supabase } from '../../../../../../lib/supabase.js';
import { verifyAdminRole } from '../../../../../../lib/papers-storage.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export async function GET(request, { params }) {
  const auth = await requireApiAdminSession(request);
  if (auth.error) return auth.error;
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
  }
  const lookup = supabase.from('papers')
    .select('id, conducting_institution_id, is_published, storage_path, checksum_sha256');
  const { data: paper, error } = await (new URL(request.url).searchParams.get('by') === 'upload'
    ? lookup.eq('metadata->>client_upload_id', id).eq('metadata->>intent_created_by', auth.userId).maybeSingle()
    : lookup.eq('id', id).maybeSingle());
  if (error) return NextResponse.json({ error: 'Unable to check paper status.' }, { status: 503 });
  if (!paper) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
  const scope = await verifyAdminRole({ userId: auth.userId, institutionId: paper.conducting_institution_id });
  if (!scope.authorized) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
  return NextResponse.json({
    success: true,
    status: paper.is_published ? 'published' : paper.storage_path && !paper.storage_path.startsWith('incoming/') && paper.checksum_sha256 ? 'draft' : 'pending',
    id: paper.id,
  });
}
