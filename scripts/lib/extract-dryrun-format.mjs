import { computeEffectiveTotalMarks } from '../../lib/ai/extractor.js';

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KiB (${num} bytes)`;
  return `${(num / (1024 * 1024)).toFixed(2)} MiB (${num} bytes)`;
}

function buildTreeOrderedQuestions(questions = []) {
  const byParent = new Map();
  const keySet = new Set(questions.map((q) => q.local_key));

  for (const q of questions) {
    const parentKey =
      q.parent_local_key && keySet.has(q.parent_local_key)
        ? q.parent_local_key
        : '__ROOT__';
    if (!byParent.has(parentKey)) byParent.set(parentKey, []);
    byParent.get(parentKey).push(q);
  }

  for (const list of byParent.values()) {
    list.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  }

  const ordered = [];
  const visited = new Set();

  function walk(parentKey, depth) {
    const children = byParent.get(parentKey) || [];
    for (const q of children) {
      if (visited.has(q.local_key)) continue;
      visited.add(q.local_key);
      ordered.push({ question: q, depth });
      walk(q.local_key, depth + 1);
    }
  }

  walk('__ROOT__', 0);
  // Safety net for any disconnected node
  for (const q of questions) {
    if (!visited.has(q.local_key)) {
      ordered.push({ question: q, depth: 0 });
    }
  }
  return ordered;
}

/**
 * Pure report formatter for `npm run extract:dryrun`.
 */
export function formatDryRunReport({
  fileName,
  fileSizeBytes,
  totalPages,
  localTextPreview,
  usability,
  extractionMode,
  noGemini = false,
  modelName = null,
  promptVersion = null,
  usageMetadata = null,
  durationMs = null,
  validation = null,
  data = null,
  savedJsonPath = null,
} = {}) {
  const lines = [];
  const safeName = fileName || 'unknown.pdf';
  const pages = totalPages ?? usability?.totalPages ?? data?.document_quality?.page_count ?? '?';

  lines.push('================================================================');
  lines.push('EXTRACTION DRY-RUN REPORT (ZERO DATABASE ACCESS)');
  lines.push('================================================================');

  lines.push('\n1. FILE');
  lines.push(`   Name : ${safeName}`);
  lines.push(`   Size : ${formatBytes(fileSizeBytes)}`);
  lines.push(`   Pages: ${pages}`);

  lines.push('\n2. LOCAL TEXT');
  if (usability) {
    lines.push(
      `   Raw chars / Meaningful chars : ${usability.rawCharCount} / ${usability.meaningfulCharCount}`
    );
    lines.push(
      `   Real alphabetic words / Unique: ${usability.realWordCount} / ${usability.uniqueWordCount}`
    );
    lines.push(
      `   Stripped URL/domain tokens   : ${usability.strippedUrlCount} | Watermark lines: ${usability.strippedWatermarkLinesCount}`
    );
    const previewOneLine = String(localTextPreview || usability.previewText || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150);
    lines.push(`   First 150 chars              : ${previewOneLine ? `"${previewOneLine}"` : '(empty)'}`);
    lines.push(`   Usable                       : ${usability.isUsable ? 'YES' : 'NO'}`);
    lines.push(`   Reason                       : ${usability.reason}`);
    lines.push(
      `   Thresholds                   : chars >= ${usability.requiredMinChars}, words >= ${usability.requiredMinWords} (${usability.totalPages} page(s) x ${Math.round(usability.requiredMinWords / Math.max(1, usability.totalPages))}), unique >= ${usability.requiredMinUniqueWords}`
    );
  } else {
    lines.push('   Local text inspection skipped or unavailable (pre-parse failure).');
  }

  lines.push('\n3. MODE CHOSEN');
  lines.push(`   ${extractionMode || 'NOT DETERMINED'}`);

  lines.push('\n4. GEMINI');
  if (noGemini) {
    lines.push('   Skipped (--no-gemini local dry-run mode; 0 API calls).');
  } else {
    lines.push(`   Model         : ${modelName || 'N/A'}`);
    lines.push(`   Prompt Version: ${promptVersion || 'N/A'}`);
    lines.push(
      `   Tokens        : input=${usageMetadata?.inputTokens ?? 'N/A'}, output=${usageMetadata?.outputTokens ?? 'N/A'}`
    );
    lines.push(
      `   Duration      : ${durationMs != null ? `${(durationMs / 1000).toFixed(2)}s` : 'N/A'}`
    );
  }

  lines.push('\n5. VALIDATION');
  if (noGemini) {
    lines.push('   Skipped (--no-gemini).');
  } else if (validation?.ok) {
    lines.push(
      `   Status: OK (questions=${data?.questions?.length ?? 0}, synthesized_parents=${validation.synthesizedParentCount ?? 0})`
    );
  } else {
    lines.push(
      `   Status: FAILED | code=${validation?.code || 'UNKNOWN'} | reason=${validation?.error || 'unknown error'}`
    );
  }

  lines.push('\n6. QUESTION TREE');
  const questions = data?.questions || [];
  if (noGemini || questions.length === 0) {
    lines.push(noGemini ? '   Skipped (--no-gemini).' : '   No extracted questions.');
  } else {
    const orGroupIndexMap = new Map();
    let orCounter = 0;
    const ordered = buildTreeOrderedQuestions(questions);
    for (const { question: q, depth } of ordered) {
      const indent = '   ' + '  '.repeat(depth);
      const qNum = q.question_number ? `Q.${q.question_number}` : `[${q.local_key}]`;
      const meta = [];
      if (q.section_label) meta.push(`section=${q.section_label}`);
      if (q.marks != null) meta.push(`marks=${q.marks}`);
      if (q.question_type) meta.push(`type=${q.question_type}`);
      if (q.confidence != null) {
        const lowFlag = q.confidence < 0.8 ? ' [LOW CONFIDENCE < 0.8]' : '';
        meta.push(`conf=${q.confidence.toFixed(2)}${lowFlag}`);
      }
      if (q.or_group_id) {
        if (!orGroupIndexMap.has(q.or_group_id)) {
          orCounter += 1;
          orGroupIndexMap.set(q.or_group_id, `OR-${orCounter}`);
        }
        meta.push(`[${orGroupIndexMap.get(q.or_group_id)}]`);
      }
      if (q.extra_data?.synthesized) meta.push('[SYNTHESIZED PARENT]');

      lines.push(`${indent}- ${qNum} (${meta.join(' | ') || 'no metadata'})`);
      lines.push(`${indent}  ${String(q.question_text || '').replace(/\r?\n/g, ' ')}`);

      const mcqOptions = q.extra_data?.mcq_options;
      if (Array.isArray(mcqOptions) && mcqOptions.length > 0) {
        lines.push(`${indent}  Options: ${mcqOptions.map((o) => String(o)).join(' | ')}`);
      }
    }
  }

  lines.push('\n7. DOCUMENT QUALITY');
  if (noGemini || !data?.document_quality) {
    lines.push(noGemini ? '   Skipped (--no-gemini).' : '   Unavailable.');
  } else {
    const dq = data.document_quality;
    lines.push(
      `   page_count=${dq.page_count}, is_scanned=${dq.is_scanned}, overall_confidence=${dq.overall_confidence}, notes=${dq.notes ? `"${dq.notes}"` : 'none'}`
    );
  }

  lines.push('\n8. MARKS CHECK (OR-GROUPS COUNTED ONCE)');
  if (noGemini || !data?.questions?.length) {
    lines.push(noGemini ? '   Skipped (--no-gemini).' : '   Unavailable.');
  } else {
    const normalizedForCompute = data.questions.map((q) => ({
      ...q,
      parent_question_id: q.parent_local_key ?? q.parent_question_id ?? null,
    }));
    const computed = computeEffectiveTotalMarks(normalizedForCompute);
    const declared = data.summary?.total_marks_detected ?? null;
    lines.push(
      `   Extracted sum (OR counted once): ${computed} | Declared max marks: ${declared ?? 'not detected'}`
    );
  }

  if (savedJsonPath) {
    lines.push(`\nSaved raw JSON: ${savedJsonPath}`);
  }
  lines.push('================================================================');
  return lines.join('\n');
}
