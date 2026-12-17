import test from 'node:test';
import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { uploadSinglePaperPipeline } from '../../app/admin/(panel)/papers/paperUploadClient.js';

const paperId = 'TEST_paper_id';
const signedUrl = 'https://storage.example.test/signed';
const params = {
  file: new File(['TEST_ PDF bytes'], 'TEST_paper.pdf', { type: 'application/pdf' }),
  examinationYear: 2026,
  examinationSession: '2026',
};

async function exercise(finalizeResponse, putFails = false) {
  const previousFetch = globalThis.fetch;
  const calls = [];
  let capturedPaperId;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url === '/api/upload/intent') {
      return Response.json({ paper_id: paperId, signed_url: signedUrl });
    }
    if (url === signedUrl) {
      return new Response('', { status: putFails ? 500 : 200 });
    }
    if (url === '/api/upload/finalize') {
      if (finalizeResponse instanceof Error) throw finalizeResponse;
      return finalizeResponse;
    }
    if (url === '/api/papers/delete') return Response.json({ success: true });
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    await assert.rejects(uploadSinglePaperPipeline({ ...params, onPaperId: (id) => { capturedPaperId = id; } }), (error) => {
      if (putFails) assert.match(error.message, /Storage upload failed/);
      else { assert.match(error.message, /existing paper in Papers/); assert.equal(capturedPaperId, paperId); }
      return true;
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
  return calls;
}

test('a network error after finalize is dispatched retains the draft', async () => {
  const calls = await exercise(new Error('TEST_ network failure'));
  assert.deepEqual(calls.map(({ url }) => url), ['/api/upload/intent', signedUrl, '/api/upload/finalize']);
});

test('an HTTP 5xx finalize response retains the draft', async () => {
  const calls = await exercise(Response.json({ error: 'TEST_ failed' }, { status: 503 }));
  assert.deepEqual(calls.map(({ url }) => url), ['/api/upload/intent', signedUrl, '/api/upload/finalize']);
});

test('a signed PUT failure retains the draft before finalization starts', async () => {
  const calls = await exercise(null, true);
  assert.deepEqual(calls.map(({ url }) => url), ['/api/upload/intent', signedUrl]);
});
