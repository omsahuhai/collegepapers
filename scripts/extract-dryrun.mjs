import fs from 'node:fs';
import path from 'node:path';
import { analyzePaper, MAX_AI_PDF_BYTES, PROMPT_VERSION } from '../lib/ai/extractor.js';
import { formatDryRunReport } from './lib/extract-dryrun-format.mjs';

function loadGeminiEnvOnly() {
  for (const fname of ['.env', '.env.local']) {
    const envPath = path.join(process.cwd(), fname);
    if (!fs.existsSync(envPath)) continue;
    for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      if (key !== 'GEMINI_API_KEY' && key !== 'GEMINI_AI_MODEL') continue;
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const noGemini = args.includes('--no-gemini');
  const fileArg = args.find((a) => !a.startsWith('-'));

  if (!fileArg) {
    console.error('Usage: npm run extract:dryrun -- <path-to-pdf> [--no-gemini]');
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`[extract:dryrun] File not found: ${resolvedPath}`);
    process.exit(1);
  }

  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile()) {
    console.error(`[extract:dryrun] Not a regular file: ${resolvedPath}`);
    process.exit(1);
  }

  if (!noGemini) {
    loadGeminiEnvOnly();
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const modelName = process.env.GEMINI_AI_MODEL?.trim();
    if (!apiKey || !modelName) {
      const missing = [!apiKey && 'GEMINI_API_KEY', !modelName && 'GEMINI_AI_MODEL']
        .filter(Boolean)
        .join(' and ');
      console.error(
        `[extract:dryrun] Missing ${missing} in environment/.env. Set them or pass --no-gemini for a zero-cost local check.`
      );
      process.exit(1);
    }
  }

  const pdfBuffer = fs.readFileSync(resolvedPath);
  if (pdfBuffer.length > MAX_AI_PDF_BYTES) {
    console.error(
      `[extract:dryrun] Rejected: PDF size (${pdfBuffer.length} bytes) exceeds AI limit (${MAX_AI_PDF_BYTES} bytes).`
    );
    process.exit(1);
  }

  const result = await analyzePaper({
    pdfBuffer,
    dryRunLocalOnly: noGemini,
  });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const baseName = path.basename(resolvedPath, path.extname(resolvedPath)).replace(/[^a-zA-Z0-9._-]+/g, '_');
  const outDir = path.join(process.cwd(), 'backups', 'dryrun');
  fs.mkdirSync(outDir, { recursive: true });
  const outFilePath = path.join(outDir, `${baseName}-${timestamp}.json`);
  const relOutPath = path.relative(process.cwd(), outFilePath);

  const jsonPayload = {
    executed_at: new Date().toISOString(),
    file_name: path.basename(resolvedPath),
    file_size_bytes: pdfBuffer.length,
    no_gemini: noGemini,
    prompt_version: result.promptVersion || PROMPT_VERSION,
    model_name: result.modelName || (noGemini ? null : process.env.GEMINI_AI_MODEL?.trim() || null),
    extraction_mode: result.extractionMode || null,
    total_pages: result.totalPages ?? result.usability?.totalPages ?? null,
    usability: result.usability || null,
    usage_metadata: result.usageMetadata || null,
    duration_ms: result.durationMs ?? null,
    validation: noGemini
      ? { skipped: true }
      : {
          ok: result.ok,
          code: result.code || null,
          error: result.error || null,
          synthesized_parent_count: result.synthesizedParentCount ?? 0,
        },
    data: result.data || null,
  };

  fs.writeFileSync(outFilePath, JSON.stringify(jsonPayload, null, 2), 'utf8');

  const report = formatDryRunReport({
    fileName: path.basename(resolvedPath),
    fileSizeBytes: pdfBuffer.length,
    totalPages: result.totalPages ?? result.usability?.totalPages,
    localTextPreview: result.localTextPreview,
    usability: result.usability,
    extractionMode: result.extractionMode,
    noGemini,
    modelName: jsonPayload.model_name,
    promptVersion: jsonPayload.prompt_version,
    usageMetadata: result.usageMetadata,
    durationMs: result.durationMs,
    validation: noGemini
      ? null
      : {
          ok: result.ok,
          code: result.code,
          error: result.error,
          synthesizedParentCount: result.synthesizedParentCount,
        },
    data: result.data,
    savedJsonPath: relOutPath,
  });

  console.log(report);
  if (!result.ok) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[extract:dryrun] FATAL:', err.message);
  process.exit(1);
});
