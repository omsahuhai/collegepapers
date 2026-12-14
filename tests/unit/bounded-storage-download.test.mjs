import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadBounded } from '../../lib/bounded-storage-download.js';

function bucketFor(chunks) {
  return { download: () => ({ asStream: async () => ({
    data: new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(Buffer.from(chunk)); controller.close(); } }),
    error: null,
  }) }) };
}

test('bounded storage download preserves bytes within the limit', async () => {
  assert.equal((await downloadBounded(bucketFor(['abc', 'de']), 'test', 5)).toString(), 'abcde');
});

test('bounded storage download rejects data exceeding the limit', async () => {
  await assert.rejects(downloadBounded(bucketFor(['abc', 'def']), 'test', 5), { code: 'FILE_TOO_LARGE' });
});

test('oversize error survives a failed stream cancellation', async () => {
  const bucket = { download: () => ({ asStream: async () => ({ data: new ReadableStream({
    pull(controller) { controller.enqueue(Buffer.from('oversize')); },
    cancel() { throw new Error('cancel failed'); },
  }), error: null }) }) };
  await assert.rejects(downloadBounded(bucket, 'test', 3), { code: 'FILE_TOO_LARGE' });
});
