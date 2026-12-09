import { requireFeatures } from '@/lib/feature-gate-response.js';
import { NextResponse } from 'next/server';
import { supabase } from '../../../lib/supabase.js';
import { buildPaperDownloadFilename } from '../../../lib/paper-download-filename.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(['regular', 'private']);

export async function GET(request) {
  const featureError = await requireFeatures(['previous_year_papers']);
  if (featureError) return featureError;
  const { searchParams } = new URL(request.url);
  const paperId = searchParams.get('id');
  const institutionId = searchParams.get('institution');
  const studentCategory = (searchParams.get('category') || '').toLowerCase();

  if (!UUID.test(paperId || '') || !UUID.test(institutionId || '') || !CATEGORIES.has(studentCategory)) {
    return NextResponse.json(
      { error: 'A valid paper, institution and student category are required.' },
      { status: 400 }
    );
  }

  try {
    // 1. Verify paper eligibility against the 3-argument security definer function
    const { data: allowed, error: eligibilityError } = await supabase.rpc(
      'is_paper_visible_to_institution',
      {
        p_paper_id: paperId,
        p_institution_id: institutionId,
        p_student_category: studentCategory,
      }
    );

    if (eligibilityError) {
      console.error('Paper eligibility check failed:', eligibilityError.code);
      return NextResponse.json({ error: 'Unable to verify paper eligibility.' }, { status: 503 });
    }
    if (allowed !== true) {
      return NextResponse.json(
        { error: 'Paper not found or not available.' },
        { status: 404 }
      );
    }

    // 2. Query papers table joining scheme_subjects or offering_local_subjects (ADR-03 / ADR-07)
    const { data: paper, error: paperError } = await supabase
      .from('papers')
      .select(`
        id,
        storage_bucket,
        storage_path,
        mime_type,
        file_size_bytes,
        examination_session,
        examination_year,
        conducting_institution_id,
        examination_category_id,
        assessment_type_id,
        scheme_subject_id,
        offering_local_subject_id,
        is_published,
        examination_category:examination_categories(category_code, display_name),
        assessment_type:assessment_types(code, name),
        academic_program:academic_programs(code, name),
        semester:semesters(semester_number),
        scheme_subject:scheme_subjects(subject_name, subject_code),
        offering_local_subject:offering_local_subjects(subject_name, subject_code)
      `)
      .eq('id', paperId)
      .eq('is_published', true)
      .single();

    if (paperError || !paper || paper.mime_type !== 'application/pdf' || !paper.storage_path) {
      return NextResponse.json({ error: 'Paper not found or not available.' }, { status: 404 });
    }
    if (paper.storage_bucket !== 'papers') {
      return NextResponse.json({ error: 'Invalid paper storage configuration.' }, { status: 500 });
    }

    // 3. Build clean attachment filename: <Subject>_Sem-<Semester>_<ExamOrAssessment>_<Course>_<Year>.pdf
    const downloadFilename = buildPaperDownloadFilename(paper);

    // 4. Generate short-lived signed URL (60-second expiry)
    const { data: signed, error: signedError } = await supabase.storage
      .from('papers')
      .createSignedUrl(paper.storage_path, 60, {
        download: downloadFilename,
      });

    if (signedError || !signed?.signedUrl) {
      console.error('Signed URL creation failed:', signedError?.message);
      return NextResponse.json({ error: 'Unable to create a secure download link.' }, { status: 503 });
    }

    // 5. 302 redirect to signed URL with no-store cache control
    return NextResponse.redirect(signed.signedUrl, {
      status: 302,
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (error) {
    console.error('Download handler failed:', error);
    return NextResponse.json({ error: 'Download could not be completed.' }, { status: 500 });
  }
}
