import test from 'node:test';
import assert from 'node:assert/strict';
import { isAiPaused } from '../../lib/ai/pause-state.js';
import { analyzePaper } from '../../lib/ai/extractor.js';

test('isAiPaused defaults to true unless AI_PROCESSING_ENABLED === "true"', () => {
  const prev = process.env.AI_PROCESSING_ENABLED;
  try {
    delete process.env.AI_PROCESSING_ENABLED;
    assert.equal(isAiPaused(), true);

    process.env.AI_PROCESSING_ENABLED = 'false';
    assert.equal(isAiPaused(), true);

    process.env.AI_PROCESSING_ENABLED = 'true';
    assert.equal(isAiPaused(), false);
  } finally {
    if (prev === undefined) {
      delete process.env.AI_PROCESSING_ENABLED;
    } else {
      process.env.AI_PROCESSING_ENABLED = prev;
    }
  }
});

test('analyzePaper aborts before calling Gemini when AI is paused', async () => {
  const prev = process.env.AI_PROCESSING_ENABLED;
  delete process.env.AI_PROCESSING_ENABLED;
  try {
    const res = await analyzePaper({
      pdfBuffer: Buffer.from('%PDF-1.4\nsample\n%%EOF'),
      modelName: 'gemini-3.5-flash-lite',
      apiKey: 'test-key-not-used',
      pdfExtractor: async () => ({
        totalPages: 1,
        pageTexts: ['Q1 Explain binary search trees in detail with an example. '.repeat(4)],
        combinedText: '[Page 1]\n' + 'Q1 Explain binary search trees in detail with an example. '.repeat(4),
      }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'AI_PAUSED');
    assert.equal(res.retriable, true);
  } finally {
    if (prev === undefined) {
      delete process.env.AI_PROCESSING_ENABLED;
    } else {
      process.env.AI_PROCESSING_ENABLED = prev;
    }
  }
});
