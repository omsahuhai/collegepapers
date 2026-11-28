import { NextResponse } from 'next/server';
import { supabase } from '../../../../lib/supabase.js';
import {
  verifyAdminRole,
  writeAuditLog,
  verifyPdfMagicBytes,
  computeSha256,
  buildCanonicalStoragePath,
  MAX_FILE_SIZE_BYTES,
  PAPERS_STORAGE_BUCKET,
} from '../../../../lib/papers-storage.js';
import { extractAdminUserId } from '../intent/route.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request) {
  try {
    const userId = await extractAdminUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Authentication required. Provide a valid Bearer token or admin user header.' },
        { status: 401 }
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const paperId = body.paper_id;
    if (!paperId || !UUID_REGEX.test(paperId)) {
      return NextResponse.json({ error: "Field 'paper_id' is required and must be a valid UUID." }, { status: 400 });
    }

    // 1. Fetch draft paper row
    const { data: paper, error: fetchErr } = await supabase
      .from('papers')
      .select('*')
      .eq('id', paperId)
      .single();

    if (fetchErr || !paper) {
      return NextResponse.json({ error: 'Draft paper record not found.' }, { status: 404 });
    }

    if (paper.is_published) {
      return NextResponse.json({ error: 'Cannot finalize an already published paper.' }, { status: 400 });
    }

    if (!paper.storage_path || !paper.storage_path.startsWith('incoming/')) {
      return NextResponse.json(
        { error: `Paper cannot be finalized: current storage_path is not in incoming/ (${paper.storage_path})` },
        { status: 400 }
      );
    }

    // 2. Authorize admin
    const authCheck = await verifyAdminRole({
      userId,
      institutionId: paper.conducting_institution_id,
    });
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: `Forbidden: ${authCheck.reason || 'Insufficient administrative privileges.'}` },
        { status: 403 }
      );
    }

    // 3. Download the uploaded object from storage
    const { data: fileBlob, error: dlErr } = await supabase.storage
      .from(paper.storage_bucket || PAPERS_STORAGE_BUCKET)
      .download(paper.storage_path);

    if (dlErr || !fileBlob) {
      return NextResponse.json(
        { error: `Uploaded object not found at temporary path '${paper.storage_path}'. Client upload must complete before finalization.` },
        { status: 400 }
      );
    }

    const fileBuffer = Buffer.from(await fileBlob.arrayBuffer());

    // 4. Validate file size (enforce 50MB limit again server-side)
    if (fileBuffer.length === 0) {
      await supabase.storage.from(paper.storage_bucket).remove([paper.storage_path]);
      return NextResponse.json({ error: 'Uploaded file is empty (0 bytes).' }, { status: 400 });
    }

    if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
      await supabase.storage.from(paper.storage_bucket).remove([paper.storage_path]);
      return NextResponse.json(
        { error: `File exceeds maximum allowed size of 50MB (${fileBuffer.length} bytes received).` },
        { status: 400 }
      );
    }

    // 5. Verify %PDF- magic bytes
    if (!verifyPdfMagicBytes(fileBuffer)) {
      await supabase.storage.from(paper.storage_bucket).remove([paper.storage_path]);
      return NextResponse.json(
        { error: 'Invalid file format: file missing %PDF- magic byte header.' },
        { status: 400 }
      );
    }

    // 6. Compute real SHA-256 checksum
    const checksumSha256 = computeSha256(fileBuffer);

    // 7. Check for duplicate checksum in papers table
    const { data: duplicatePaper, error: dupCheckErr } = await supabase
      .from('papers')
      .select('id, storage_path')
      .eq('checksum_sha256', checksumSha256)
      .neq('id', paper.id)
      .limit(1);

    if (!dupCheckErr && duplicatePaper && duplicatePaper.length > 0) {
      await supabase.storage.from(paper.storage_bucket).remove([paper.storage_path]);
      return NextResponse.json(
        {
          error: `Duplicate paper rejected: identical content already exists in paper ${duplicatePaper[0].id} at '${duplicatePaper[0].storage_path}'.`,
          duplicate_of: duplicatePaper[0].id,
        },
        { status: 409 }
      );
    }

    // 8. Resolve hierarchy codes for canonical path
    // 8a. Program code
    const { data: prog } = await supabase
      .from('academic_programs')
      .select('code')
      .eq('id', paper.academic_program_id)
      .single();

    // 8b. Scheme code and authority institution
    const { data: scheme } = await supabase
      .from('academic_schemes')
      .select('code, authority_institution_id')
      .eq('id', paper.academic_scheme_id)
      .single();

    // 8c. Authority code (scheme authority for semester_exam, conducting inst for internal_exams)
    const { data: cat } = await supabase
      .from('examination_categories')
      .select('category_code')
      .eq('id', paper.examination_category_id)
      .single();

    const isInternal = cat?.category_code === 'internal_exams';
    const authorityInstId = isInternal ? paper.conducting_institution_id : (scheme?.authority_institution_id || paper.conducting_institution_id);

    const { data: authInst } = await supabase
      .from('institutions')
      .select('code')
      .eq('id', authorityInstId)
      .single();

    // 8d. Semester number
    const { data: sem } = await supabase
      .from('semesters')
      .select('semester_number')
      .eq('id', paper.semester_id)
      .single();

    // 8e. Subject code
    let subjectCode = 'paper';
    if (paper.scheme_subject_id) {
      const { data: subj } = await supabase
        .from('scheme_subjects')
        .select('subject_code')
        .eq('id', paper.scheme_subject_id)
        .single();
      subjectCode = subj?.subject_code || 'paper';
    } else if (paper.offering_local_subject_id) {
      const { data: localSubj } = await supabase
        .from('offering_local_subjects')
        .select('subject_code')
        .eq('id', paper.offering_local_subject_id)
        .single();
      subjectCode = localSubj?.subject_code || 'paper';
    }

    // 8f. Assessment type code if present
    let assessmentCode = null;
    if (paper.assessment_type_id) {
      const { data: assess } = await supabase
        .from('assessment_types')
        .select('code')
        .eq('id', paper.assessment_type_id)
        .single();
      assessmentCode = assess?.code || null;
    }

    // 9. Build canonical storage path
    const canonicalPath = buildCanonicalStoragePath({
      authorityCode: authInst?.code || 'univ',
      programCode: prog?.code || 'prog',
      schemeCode: scheme?.code || 'scheme',
      semesterNumber: sem?.semester_number || 1,
      subjectCode,
      categoryCode: cat?.category_code || 'semester_exam',
      session: paper.examination_session || String(paper.examination_year),
      assessmentCode,
    });

    // 10. Check if canonical storage path is already occupied
    const { data: existingPathPaper } = await supabase
      .from('papers')
      .select('id')
      .eq('storage_bucket', paper.storage_bucket)
      .eq('storage_path', canonicalPath)
      .neq('id', paper.id)
      .limit(1);

    if (existingPathPaper && existingPathPaper.length > 0) {
      await supabase.storage.from(paper.storage_bucket).remove([paper.storage_path]);
      return NextResponse.json(
        { error: `A paper is already stored at canonical path '${canonicalPath}' (ID: ${existingPathPaper[0].id}).` },
        { status: 409 }
      );
    }

    // 11. Move physical storage object to canonical path
    const { error: moveErr } = await supabase.storage
      .from(paper.storage_bucket)
      .move(paper.storage_path, canonicalPath);

    if (moveErr) {
      return NextResponse.json(
        { error: `Storage move failed: ${moveErr.message}` },
        { status: 500 }
      );
    }

    // 12. Update papers row with finalized metadata (leave is_published = false)
    const { data: finalizedPaper, error: updateErr } = await supabase
      .from('papers')
      .update({
        storage_path: canonicalPath,
        checksum_sha256: checksumSha256,
        file_size_bytes: fileBuffer.length,
        mime_type: 'application/pdf',
        updated_at: new Date().toISOString(),
      })
      .eq('id', paper.id)
      .select()
      .single();

    if (updateErr) {
      // Revert file move
      await supabase.storage.from(paper.storage_bucket).move(canonicalPath, paper.storage_path);
      return NextResponse.json(
        { error: `Database update failed: ${updateErr.message}` },
        { status: 500 }
      );
    }

    // 13. Write append-only audit log
    await writeAuditLog({
      actorUserId: userId,
      institutionId: paper.conducting_institution_id,
      action: 'PAPER_UPLOAD_FINALIZED',
      entityId: paper.id,
      beforeData: {
        storage_path: paper.storage_path,
        is_published: false,
      },
      afterData: {
        storage_path: canonicalPath,
        checksum_sha256: checksumSha256,
        file_size_bytes: fileBuffer.length,
        is_published: false,
      },
    });

    return NextResponse.json({
      success: true,
      paper: finalizedPaper,
    });
  } catch (err) {
    console.error('Finalize upload exception:', err);
    return NextResponse.json({ error: 'Internal server error finalizing upload.' }, { status: 500 });
  }
}
