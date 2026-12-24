import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase.js';
import { isProductionEnvironment } from '@/lib/supabase-public-config.js';
import { PAPERS_STORAGE_BUCKET } from '@/lib/papers-storage.js';
import { analyzePaper, truncateErrorMessage, MAX_AI_PDF_BYTES } from '@/lib/ai/extractor.js';
import { downloadBounded } from '@/lib/bounded-storage-download.js';
import { runGroupAnalysis } from '@/lib/ai/historian.js';
import { AI_PAUSED_MESSAGE, isAiPaused } from '@/lib/ai/pause-state.js';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';
export const maxDuration = 300;

function verifyWorkerSecret(request) {
  const configuredSecret = isProductionEnvironment()
    ? process.env.V2_AI_WORKER_SECRET
    : process.env.AI_WORKER_SECRET;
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

async function claimNextRunnableJob(workerRunId, geminiConfigured) {
  // Prioritize newly published paper_extraction jobs so student paper views become ready first;
  // fall through to zero-AI group_analysis jobs even when Gemini credentials are unavailable.
  if (geminiConfigured) {
    const { data: extractionJob, error: extractionClaimError } = await supabase.rpc(
      'claim_next_paper_processing_job',
      {
        p_worker_run_id: workerRunId,
        p_lease_seconds: 360,
        p_job_type: 'paper_extraction',
      }
    );

    if (extractionClaimError) {
      return { error: extractionClaimError, job: null };
    }
    if (extractionJob) {
      return { error: null, job: extractionJob };
    }
  }

  const { data: groupJob, error: groupClaimError } = await supabase.rpc(
    'claim_next_paper_processing_job',
    {
      p_worker_run_id: workerRunId,
      p_lease_seconds: 360,
      p_job_type: 'group_analysis',
    }
  );

  if (groupClaimError) {
    return { error: groupClaimError, job: null };
  }

  return { error: null, job: groupJob || null };
}

export async function POST(request) {
  const auth = verifyWorkerSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const hasModelConfig = Boolean(process.env.GEMINI_AI_MODEL?.trim());
  const hasApiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const geminiConfigured = hasModelConfig && hasApiKey;
  const aiPaused = isAiPaused();
  const workerRunId = crypto.randomUUID();

  try {
    const { error: claimError, job } = await claimNextRunnableJob(
      workerRunId,
      geminiConfigured && !aiPaused
    );

    if (claimError) {
      return NextResponse.json(
        { error: truncateErrorMessage(`Failed to claim job: ${claimError.message}`) },
        { status: 500 }
      );
    }

    if (!job) {
      // Preserve 503 config guard for pending extraction work when Gemini env vars are absent.
      if (!geminiConfigured) {
        const missingCode = !hasModelConfig ? 'MISSING_MODEL_CONFIG' : 'MISSING_API_KEY';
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

      if (aiPaused) {
        return NextResponse.json({
          ok: true,
          claimed: false,
          paused: true,
          message: AI_PAUSED_MESSAGE,
        });
      }

      return NextResponse.json({ ok: true, claimed: false, message: 'No runnable jobs.' });
    }

    try {
      if (job.job_type === 'group_analysis') {
        const comparisonGroupId = job.target_comparison_group_id;
        const analysis = await runGroupAnalysis({
          comparisonGroupId,
          supabaseClient: supabase,
        });

        const { data: completionData, error: completeError } = await supabase.rpc(
          'complete_group_analysis_job',
          {
            p_job_id: job.job_id,
            p_worker_run_id: workerRunId,
            p_cluster_assignments: analysis.p_cluster_assignments,
            p_analytics: analysis.p_analytics,
          }
        );

        if (completeError) {
          throw new Error(`Failed to complete group_analysis job: ${completeError.message}`);
        }

        return NextResponse.json({
          ok: true,
          claimed: true,
          job_type: 'group_analysis',
          job_id: job.job_id,
          comparison_group_id: comparisonGroupId,
          clusters_saved: completionData?.clusters_saved ?? analysis.p_cluster_assignments.length,
          questions_clustered: completionData?.questions_clustered ?? analysis.stats.question_count,
          analytics_id: completionData?.analytics_id ?? null,
        });
      }
      if (aiPaused) {
        await supabase.rpc('release_paper_processing_job_no_penalty', {
          p_job_id: job.job_id,
          p_worker_run_id: workerRunId,
          p_reason: AI_PAUSED_MESSAGE,
        });
        return NextResponse.json({
          ok: true,
          claimed: false,
          paused: true,
          message: AI_PAUSED_MESSAGE,
        });
      }

      const { data: paperMeta, error: metaError } = await supabase
        .from('papers')
        .select(`
          id,
          examination_session,
          examination_year,
          metadata,
          academic_program:academic_programs(name),
          semester:semesters(semester_number, period_kind, name),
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

      let pdfBuffer;
      try {
        pdfBuffer = await downloadBounded(supabase.storage.from(job.storage_bucket || PAPERS_STORAGE_BUCKET), job.storage_path, MAX_AI_PDF_BYTES);
      } catch (error) {
        const tooLarge = error.code === 'FILE_TOO_LARGE';
        await supabase.rpc('fail_paper_processing_job', {
          p_job_id: job.job_id,
          p_worker_run_id: workerRunId,
          p_error_message: tooLarge ? 'PDF exceeds the AI size limit.' : 'Storage download failed.',
          p_is_permanent: tooLarge,
        });
        return NextResponse.json({ ok: false, claimed: true, job_id: job.job_id, retriable: !tooLarge }, { status: tooLarge ? 400 : 500 });
      }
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
          semester_number: paperMeta.semester?.period_kind === 'semester' ? paperMeta.semester.semester_number : null,
          academic_period: paperMeta.semester?.name || null,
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
