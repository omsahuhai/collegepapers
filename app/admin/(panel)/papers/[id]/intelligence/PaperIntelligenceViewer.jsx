'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import styles from '../../../../../../styles/admin/admin.module.css';

function formatTimestamp(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return String(ts);
  }
}

function StatusBadge({ status }) {
  const badgeClass =
    status === 'completed'
      ? styles.statusActive
      : status === 'dead_letter' || status === 'failed'
        ? styles.statusRevoked
        : status === 'pending' || status === 'processing'
          ? styles.roleBadgeSuper
          : styles.roleBadgeEditor;

  return <span className={`${styles.statusBadge} ${badgeClass}`}>{status || 'unknown'}</span>;
}

function QuestionTreeNode({ node, depth = 0 }) {
  const extraEntries = Object.entries(node.extra_data || {}).filter(
    ([k]) => k !== 'synthesized' && k !== 'reason'
  );
  const mcqOptions = Array.isArray(node.extra_data?.mcq_options)
    ? node.extra_data.mcq_options
    : null;

  return (
    <div
      style={{
        marginLeft: depth > 0 ? `${Math.min(depth * 1.5, 4.5)}rem` : 0,
        borderLeft: depth > 0 ? '2px solid color-mix(in srgb, var(--accent-primary) 35%, transparent)' : 'none',
        paddingLeft: depth > 0 ? '0.9rem' : 0,
        display: 'grid',
        gap: '0.55rem',
      }}
    >
      <div
        className={styles.semesterCard}
        style={
          node.isSynthesized
            ? {
                borderStyle: 'dashed',
                borderColor: 'color-mix(in srgb, var(--accent-amber) 55%, transparent)',
                background: 'color-mix(in srgb, var(--accent-amber) 6%, transparent)',
              }
            : undefined
        }
      >
        <div className={styles.semesterCardHeader}>
          <div className={styles.actionRow}>
            <strong>
              {node.question_number ? `Q.${node.question_number}` : `Item #${node.display_order}`}
            </strong>
            {node.isSynthesized ? (
              <span
                className={`${styles.statusBadge}`}
                style={{
                  background: 'color-mix(in srgb, var(--accent-amber) 16%, transparent)',
                  color: 'var(--accent-amber)',
                }}
              >
                Synthesized Placeholder (missing parent)
              </span>
            ) : null}
            {node.orGroupNumber ? (
              <span className={`${styles.statusBadge} ${styles.roleBadgeInst}`}>
                {`OR Group #${node.orGroupNumber}`}
              </span>
            ) : null}
            {node.question_type ? (
              <span className={styles.depChip}>{node.question_type}</span>
            ) : null}
            {node.section_label ? (
              <span className={styles.depChip}>Section: {node.section_label}</span>
            ) : null}
            {node.unit_reference ? (
              <span className={styles.depChip}>Unit: {node.unit_reference}</span>
            ) : null}
          </div>

          <div className={styles.actionRow}>
            {node.marks !== null && node.marks !== undefined ? (
              <span className={styles.scopePill}>{node.marks} Marks</span>
            ) : null}
            {node.confidence !== null && node.confidence !== undefined ? (
              <span className={styles.depChip}>
                Confidence: {Math.round(Number(node.confidence) * 100)}%
              </span>
            ) : null}
          </div>
        </div>

        <div
          style={{
            fontSize: '0.93rem',
            lineHeight: 1.55,
            color: node.isSynthesized ? 'var(--text-secondary)' : 'var(--text-primary)',
            fontStyle: node.isSynthesized ? 'italic' : 'normal',
          }}
        >
          {node.question_text}
        </div>

        {mcqOptions && mcqOptions.length > 0 ? (
          <ul
            style={{
              margin: '0.15rem 0 0 1.2rem',
              padding: 0,
              display: 'grid',
              gap: '0.25rem',
              fontSize: '0.84rem',
              color: 'var(--text-secondary)',
            }}
          >
            {mcqOptions.map((opt, idx) => (
              <li key={idx}>
                {typeof opt === 'string' ? opt : JSON.stringify(opt)}
              </li>
            ))}
          </ul>
        ) : null}

        {(Array.isArray(node.topic_tags) && node.topic_tags.length > 0) ||
        extraEntries.length > 0 ||
        node.isSynthesized ? (
          <div className={styles.depList}>
            {(node.topic_tags || []).map((tag) => (
              <span key={tag} className={styles.depChip}>
                #{tag}
              </span>
            ))}
            {node.isSynthesized && node.extra_data?.reason ? (
              <span className={styles.depChip}>reason: {String(node.extra_data.reason)}</span>
            ) : null}
            {extraEntries
              .filter(([k]) => k !== 'mcq_options')
              .map(([k, v]) => (
                <span key={k} className={styles.depChip}>
                  {k}: {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                </span>
              ))}
          </div>
        ) : null}
      </div>

      {(node.children || []).length > 0 ? (
        <div style={{ display: 'grid', gap: '0.55rem' }}>
          {node.children.map((child) => (
            <QuestionTreeNode key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function PaperIntelligenceViewer({ initialData }) {
  const [data, setData] = useState(initialData);
  const [retryingJobId, setRetryingJobId] = useState(null);
  const [banner, setBanner] = useState(null);

  const { paper, intelligence, questionTree, jobs, comparisonGroup, readOnly, canRetry, aiPaused } = data;
  const subject = paper.scheme_subject || paper.offering_local_subject;
  const latestJob = jobs?.[0] || null;

  async function refreshDetail() {
    try {
      const res = await fetch(`/api/admin/papers/${paper.id}/intelligence`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        setData(json);
      }
    } catch {
      // ignore manual refresh error
    }
  }

  async function handleRetryJob(jobId) {
    setBanner(null);
    setRetryingJobId(jobId);
    try {
      const res = await fetch('/api/admin/ai/jobs/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_id: jobId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setBanner({ type: 'error', text: json?.error || 'Retry failed.' });
        return;
      }
      setBanner({
        type: 'success',
        text: `Re-enqueued paper extraction job (${json.new_job_id}) cleanly with attempt_count = 0.`,
      });
      await refreshDetail();
    } catch {
      setBanner({ type: 'error', text: 'Network error retrying AI job.' });
    } finally {
      setRetryingJobId(null);
    }
  }

  const syllabusEntries = Object.entries(intelligence?.syllabus_weightage || {}).sort(
    (a, b) => Number(b[1] || 0) - Number(a[1] || 0)
  );
  const topicEntries = Object.entries(intelligence?.topic_frequency || {}).sort(
    (a, b) => Number(b[1] || 0) - Number(a[1] || 0)
  );

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <div className={styles.actionRow} style={{ justifyContent: 'space-between' }}>
        <Link href="/admin/papers" className={styles.backLink}>
          ← Back to Papers Console
        </Link>
        <div className={styles.actionRow}>
          <a
            href={`/api/admin/papers/${paper.id}/pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.smallBtn} ${styles.smallBtnPrimary}`}
            style={{ textDecoration: 'none' }}
          >
            View PDF ↗
          </a>
          <Link href="/admin/ai" className={styles.smallBtn} style={{ textDecoration: 'none' }}>
            AI Management
          </Link>
          {comparisonGroup ? (
            <Link
              href={`/admin/analytics?group=${comparisonGroup.id}`}
              className={styles.smallBtnPrimary}
              style={{ textDecoration: 'none' }}
            >
              Open Comparison Group Analytics →
            </Link>
          ) : null}
        </div>
      </div>

      {aiPaused ? (
        <div className={styles.infoBanner} role="status">
          <div className={styles.infoBannerTitle}>AI Processing Paused</div>
          <p className={styles.infoBannerText}>
            Live Gemini extraction is currently paused (see <code>docs/FUTURE_WORK.md</code>). Existing
            job telemetry is preserved, and new retries/extractions are held until AI is resumed.
          </p>
        </div>
      ) : null}

      {banner ? (
        <div
          className={banner.type === 'error' ? styles.alertError : styles.alertSuccess}
          role={banner.type === 'error' ? 'alert' : 'status'}
        >
          <span>{banner.text}</span>
        </div>
      ) : null}

      <section className={styles.heroCard} aria-label="Paper AI overview">
        <div className={styles.heroTop}>
          <div>
            <span className={`${styles.comingSoonPill} ${styles.activePill}`}>
              {readOnly ? 'Read-Only Inspection' : 'Super Admin Inspection'}
            </span>
            <h1 className={styles.heroTitle}>
              AI Intelligence · {paper.title || paper.original_filename || 'Paper'}
            </h1>
          </div>
          <div className={styles.actionRow}>
            <span
              className={`${styles.statusBadge} ${
                paper.is_published ? styles.statusActive : styles.roleBadgeEditor
              }`}
            >
              {paper.is_published ? 'Published' : 'Unpublished Draft'}
            </span>
            {intelligence ? <StatusBadge status={intelligence.status} /> : null}
          </div>
        </div>

        <p className={styles.heroDesc}>
          <strong>{paper.institution?.name}</strong> ({paper.institution?.code}) ·{' '}
          {paper.program?.code} · {paper.scheme?.code} · Sem {paper.semester?.semester_number} ·{' '}
          {subject ? `${subject.subject_name} (${subject.subject_code})` : 'Subject'} ·{' '}
          {paper.examination_category?.display_name}
          {paper.assessment_type ? ` (${paper.assessment_type.name})` : ''} ·{' '}
          {paper.examination_session} ({paper.examination_year})
        </p>

        <div className={styles.statsRow}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{questionTree?.totalCount ?? 0}</div>
            <div className={styles.statCaption}>Extracted Questions</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{questionTree?.orGroupCount ?? 0}</div>
            <div className={styles.statCaption}>OR Groups</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{questionTree?.synthesizedCount ?? 0}</div>
            <div className={styles.statCaption}>Synthesized Parents</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{jobs?.length ?? 0}</div>
            <div className={styles.statCaption}>Processing Jobs</div>
          </div>
        </div>
      </section>

      {!intelligence ? (
        <section className={styles.infoBanner} role="status" aria-label="Not processed yet">
          <div className={styles.infoBannerTitle}>
            Not Processed Yet {latestJob ? `· Latest Job Status: ${latestJob.status}` : ''}
          </div>
          <p className={styles.infoBannerText}>
            No <code>paper_intelligence</code> row exists for this paper yet.
            {latestJob
              ? ` Latest paper_extraction job (${latestJob.id}) is currently '${latestJob.status}' with ${latestJob.attempt_count}/${latestJob.max_attempts} attempts.`
              : paper.is_published
                ? ' No active extraction job found.'
                : ' Publish this paper from the Papers Console to automatically enqueue Phase 7 AI extraction.'}
          </p>
        </section>
      ) : (
        <>
          <section className={styles.panelCard} aria-label="Extraction metadata and document quality">
            <div className={styles.panelCardHeader}>
              <div>
                <h2 className={styles.panelCardTitle}>Extraction Summary &amp; Document Quality</h2>
                <p className={styles.panelCardSubtitle}>
                  Model provenance, document quality telemetry, syllabus weightage, and topic frequencies.
                </p>
              </div>
              {comparisonGroup ? (
                <Link
                  href={`/admin/analytics?group=${comparisonGroup.id}`}
                  className={styles.smallBtn}
                  style={{ textDecoration: 'none' }}
                >
                  Comparison Group: <code>{comparisonGroup.id.slice(0, 8)}…</code> →
                </Link>
              ) : (
                <span className={styles.metaSubtext}>No comparison group resolved yet</span>
              )}
            </div>

            {intelligence.error_message ? (
              <div className={styles.alertError}>
                <span>Latest intelligence error: {intelligence.error_message}</span>
              </div>
            ) : null}

            <div className={styles.profileGrid}>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Status &amp; Processed At</span>
                <span className={styles.profileValue}>
                  {intelligence.status} · {formatTimestamp(intelligence.processed_at)}
                </span>
              </div>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Model Provider &amp; Name</span>
                <span className={styles.profileValue}>
                  {intelligence.model_provider || '—'} / {intelligence.model_name || '—'}
                </span>
              </div>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Prompt &amp; Schema Version</span>
                <span className={styles.profileValue}>
                  {intelligence.prompt_version || '—'} · Schema v{intelligence.schema_version ?? 1}
                </span>
              </div>
              <div className={styles.profileItem}>
                <span className={styles.profileLabel}>Document Quality</span>
                <span className={styles.profileValue}>
                  {intelligence.document_quality
                    ? `${intelligence.document_quality.page_count ?? '?'} page(s) · ${
                        intelligence.document_quality.is_scanned ? 'Scanned' : 'Text PDF'
                      } · ${
                        intelligence.document_quality.overall_confidence !== undefined
                          ? `${Math.round(
                              Number(intelligence.document_quality.overall_confidence) * 100
                            )}% conf`
                          : '—'
                      }`
                    : '—'}
                </span>
              </div>
            </div>

            {intelligence.document_quality?.notes ? (
              <div className={styles.infoBanner}>
                <div className={styles.infoBannerTitle}>Document Quality Notes</div>
                <p className={styles.infoBannerText}>{intelligence.document_quality.notes}</p>
              </div>
            ) : null}

            {intelligence.summary ? (
              <div className={styles.semesterCard}>
                <strong>Paper Overview</strong>
                <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.55 }}>
                  {intelligence.summary.overview || 'No overview recorded.'}
                </p>
                <div className={styles.depList}>
                  {intelligence.summary.total_marks_detected !== null &&
                  intelligence.summary.total_marks_detected !== undefined ? (
                    <span className={styles.depChip}>
                      Total Marks Detected: {intelligence.summary.total_marks_detected}
                    </span>
                  ) : null}
                  {intelligence.summary.exam_duration_minutes ? (
                    <span className={styles.depChip}>
                      Duration: {intelligence.summary.exam_duration_minutes} min
                    </span>
                  ) : null}
                </div>
                {Array.isArray(intelligence.summary.instructions) &&
                intelligence.summary.instructions.length > 0 ? (
                  <ul
                    style={{
                      margin: '0.25rem 0 0 1.2rem',
                      padding: 0,
                      fontSize: '0.84rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {intelligence.summary.instructions.map((inst, idx) => (
                      <li key={idx}>{inst}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            <div className={styles.formGrid} style={{ alignItems: 'start' }}>
              <div className={styles.semesterCard}>
                <strong>Syllabus Weightage (%)</strong>
                {syllabusEntries.length === 0 ? (
                  <span className={styles.metaSubtext}>No unit weightage breakdown stored.</span>
                ) : (
                  <div style={{ display: 'grid', gap: '0.4rem' }}>
                    {syllabusEntries.map(([unit, pct]) => (
                      <div
                        key={unit}
                        style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem' }}
                      >
                        <span>{unit}</span>
                        <strong>{pct}%</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={styles.semesterCard}>
                <strong>Topic Frequency (This Paper)</strong>
                {topicEntries.length === 0 ? (
                  <span className={styles.metaSubtext}>No topic frequency breakdown stored.</span>
                ) : (
                  <div className={styles.depList}>
                    {topicEntries.map(([topic, count]) => (
                      <span key={topic} className={styles.depChip}>
                        {topic}: <strong>{count}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className={styles.panelCard} aria-label="Extracted question hierarchy">
            <div className={styles.panelCardHeader}>
              <div>
                <h2 className={styles.panelCardTitle}>
                  Extracted Questions Tree ({questionTree.totalCount})
                </h2>
                <p className={styles.panelCardSubtitle}>
                  Parent/sub-question hierarchy, OR-group alternatives, confidence scores, question types, and synthesized parent markers.
                </p>
              </div>
            </div>

            {questionTree.roots.length === 0 ? (
              <div className={styles.emptyState}>
                No extracted questions stored for this paper yet.
              </div>
            ) : (
              <div className={styles.treeList}>
                {questionTree.roots.map((rootNode) => (
                  <QuestionTreeNode key={rootNode.id} node={rootNode} depth={0} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <section className={styles.panelCard} aria-label="Processing job history">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Processing Job History ({jobs.length})</h2>
            <p className={styles.panelCardSubtitle}>
              Attempt history and failure diagnostics from <code>paper_processing_jobs</code>.
            </p>
          </div>
          {canRetry ? null : (
            <span className={styles.metaSubtext}>
              Read-only view · only super_admin can trigger manual retries
            </span>
          )}
        </div>

        {jobs.length === 0 ? (
          <div className={styles.emptyState}>
            No AI processing jobs have been created for this paper yet.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Job ID</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Timestamps</th>
                  <th>Error / Notes</th>
                  {canRetry ? <th>Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <code>{job.id.slice(0, 8)}…</code>
                    </td>
                    <td>
                      <StatusBadge status={job.status} />
                    </td>
                    <td>
                      {job.attempt_count} / {job.max_attempts}
                    </td>
                    <td>
                      <div className={styles.metaSubtext}>
                        Created: {formatTimestamp(job.created_at)}
                      </div>
                      <div className={styles.metaSubtext}>
                        Started: {formatTimestamp(job.started_at)} · Finished:{' '}
                        {formatTimestamp(job.finished_at)}
                      </div>
                    </td>
                    <td>
                      {job.error_message ? (
                        <span style={{ color: 'var(--accent-orange)', fontSize: '0.84rem' }}>
                          {job.error_message}
                        </span>
                      ) : (
                        <span className={styles.metaSubtext}>—</span>
                      )}
                    </td>
                    {canRetry ? (
                      <td>
                        {job.can_retry ? (
                          <button
                            type="button"
                            className={styles.smallBtnPrimary}
                            disabled={retryingJobId === job.id}
                            onClick={() => handleRetryJob(job.id)}
                          >
                            {retryingJobId === job.id ? 'Retrying...' : 'Retry Job'}
                          </button>
                        ) : (
                          <span className={styles.metaSubtext}>—</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
