import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase.js';
import { PAPERS_STORAGE_BUCKET } from '@/lib/papers-storage.js';
import { analyzePaper, truncateErrorMessage } from '@/lib/ai/extractor.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';
export const maxDuration = 300;

function verifyWorkerSecret(request) {
  const configuredSecret = process.env.AI_WORKER_SECRET;
  if (!configuredSecret || !configuredSecret.trim()) {
    return { ok: false, status: 503, error: 'AI worker secret is not configured.' };
  }

  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = (request.headers.get('x-ai-worker-secret') || '').trim();
  const provided = bearerToken || headerToken;

  if (!provided) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  // Compare SHA-256 digests so timingSafeEqual never leaks secret length
  const expectedDigest = crypto.createHash('sha256').update(configuredSecret.trim()).digest();
  const providedDigest = crypto.createHash('sha256').update(provided).digest();

  if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
    return { ok: false, status: 401, error: 'Unauthorized.' };
  }

  return { ok: true };
}

export async function POST(request) {
  const auth = verifyWorkerSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  // Operational config guard before claiming any job so missing keys/models never burn attempts
  if (!process.env.GEMINI_AI_MODEL?.trim() || !process.env.GEMINI_API_KEY?.trim()) {
    const missingCode = !process.env.GEMINI_AI_MODEL?.trim()
      ? 'MISSING_MODEL_CONFIG'
      : 'MISSING_API_KEY';
    return NextResponse.json(
      {
        ok: false,
        claimed: false,
        code: missingCode,
        error: `${missingCode === 'MISSING_MODEL_CONFIG' ? 'GEMINI_AI_MODEL' : 'GEMINI_API_KEY'} environment variable is not configured.`,
      },
      { status: 503 }
    );
  }

  const workerRunId = crypto.randomUUID();

  try {
    const { data: job, error: claimError } = await supabase.rpc('claim_next_paper_processing_job', {
      p_worker_run_id: workerRunId,
      p_lease_seconds: 360,
    });

    if (claimError) {
      return NextResponse.json(
        { error: truncateErrorMessage(`Failed to claim job: ${claimError.message}`) },
        { status: 500 }
      );
    }

    if (!job) {
      return NextResponse.json({ ok: true, claimed: false, message: 'No runnable jobs.' });
    }

    try {
      const { data: paperMeta, error: metaError } = await supabase
        .from('papers')
        .select(`
          id,
          examination_session,
          examination_year,
          metadata,
          academic_program:academic_programs(name),
          semester:semesters(semester_number),
          scheme_subject:scheme_subjects(subject_name, subject_code),
          offering_local_subject:offering_local_subjects(subject_name, subject_code)
        `)
        .eq('id', job.paper_id)
        .single();

      if (metaError || !paperMeta) {
        await supabase.rpc('fail_paper_processing_job', {
          p_job_id: job.job_id,
          p_worker_run_id: workerRunId,
          p_error_message: truncateErrorMessage(`Paper metadata lookup failed: ${metaError?.message || 'not found'}`),
          p_is_permanent: false,
        });
        return NextResponse.json({ ok: false, claimed: true, job_id: job.job_id, retriable: true }, { status: 500 });
      }

      const { data: fileBlob, error: downloadError } = await supabase.storage
        .from(job.storage_bucket || PAPERS_STORAGE_BUCKET)
        .download(job.storage_path);

      if (downloadError || !fileBlob) {
        await supabase.rpc('fail_paper_processing_job', {
          p_job_id: job.job_id,
          p_worker_run_id: workerRunId,
          p_error_message: truncateErrorMessage(`Storage download failed: ${downloadError?.message || 'empty blob'}`),
          p_is_permanent: false,
        });
        return NextResponse.json({ ok: false, claimed: true, job_id: job.job_id, retriable: true }, { status: 500 });
      }

      const pdfBuffer = Buffer.from(await fileBlob.arrayBuffer());
      const subject = paperMeta.scheme_subject || paperMeta.offering_local_subject;
      const expectedTotalMarks =
        typeof paperMeta.metadata?.total_marks === 'number' ? paperMeta.metadata.total_marks : null;

      const extraction = await analyzePaper({
        pdfBuffer,
        expectedTotalMarks,
        paperContext: {
          subject_name: subject?.subject_name || null,
          subject_code: subject?.subject_code || null,
          program_name: paperMeta.academic_program?.name || null,
          semester_number: paperMeta.semester?.semester_number || null,
          examination_session: paperMeta.examination_session,
          examination_year: paperMeta.examination_year,
        },
      });

      if (!extraction.ok) {
        const isConfigMissing =
          extraction.code === 'MISSING_API_KEY' || extraction.code === 'MISSING_MODEL_CONFIG';

        if (isConfigMissing) {
          await supabase.rpc('release_paper_processing_job_no_penalty', {
            p_job_id: job.job_id,
            p_worker_run_id: workerRunId,
            p_reason: truncateErrorMessage(extraction.error),
          });
        } else {
          await supabase.rpc('fail_paper_processing_job', {
            p_job_id: job.job_id,
            p_worker_run_id: workerRunId,
            p_error_message: truncateErrorMessage(extraction.error),
            p_is_permanent: !extraction.retriable,
          });
        }

        return NextResponse.json(
          {
            ok: false,
            claimed: true,
            job_id: job.job_id,
            code: extraction.code,
            retriable: extraction.retriable,
            error: extraction.error,
          },
          { status: isConfigMissing ? 503 : 200 }
        );
      }

      const { data: completion, error: completeError } = await supabase.rpc('complete_paper_processing_job', {
        p_job_id: job.job_id,
        p_worker_run_id: workerRunId,
        p_extracted_text: null,
        p_summary: extraction.data.summary,
        p_syllabus_weightage: extraction.data.syllabus_weightage,
        p_topic_frequency: extraction.data.topic_frequency,
        p_model_provider: 'google',
        p_model_name: extraction.modelName,
        p_prompt_version: extraction.promptVersion,
        p_source_checksum: job.checksum_sha256 || job.source_checksum || null,
        p_questions: extraction.data.questions,
        p_schema_version: extraction.data.schema_version,
        p_document_quality: extraction.data.document_quality,
      });

      if (completeError) {
        await supabase.rpc('fail_paper_processing_job', {
          p_job_id: job.job_id,
          p_worker_run_id: workerRunId,
          p_error_message: truncateErrorMessage(`Completion RPC failed: ${completeError.message}`),
          p_is_permanent: false,
        });
        return NextResponse.json({ ok: false, claimed: true, job_id: job.job_id, error: completeError.message }, { status: 500 });
      }

      return NextResponse.json({
        ok: true,
        claimed: true,
        job_id: job.job_id,
        paper_id: job.paper_id,
        extraction_mode: extraction.extractionMode,
        completion,
      });
    } catch (innerErr) {
      await supabase.rpc('fail_paper_processing_job', {
        p_job_id: job.job_id,
        p_worker_run_id: workerRunId,
        p_error_message: truncateErrorMessage(`Worker exception: ${innerErr?.message || 'unknown'}`),
        p_is_permanent: false,
      });
      return NextResponse.json({ ok: false, claimed: true, job_id: job.job_id }, { status: 500 });
    }
  } catch (err) {
    console.error('AI worker route exception:', err);
    return NextResponse.json({ error: 'Internal server error processing AI jobs.' }, { status: 500 });
  }
}
