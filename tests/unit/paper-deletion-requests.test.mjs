import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSafeDeleteRequest } from '../../lib/admin/institution-guards.js';
import {
  evaluatePaperDeletionSafety,
  parsePaperDeleteRequest,
} from '../../lib/admin/paper-guards.js';

const PAPER_ID = '11111111-1111-4111-8111-111111111111';
const PAPER_NAME = 'cyber_security_and_cyber_law-cia_1-2026-sem_3-regular-sagemmc.pdf';

test('buildSafeDeleteRequest serializes extraPayload into query string for bodyless DELETE', () => {
  const { url, fetchOptions } = buildSafeDeleteRequest(
    {
      endpoint: '/api/papers/delete',
      method: 'DELETE',
      payloadKey: 'paper_id',
      id: PAPER_ID,
      extraPayload: { confirm: true },
    },
    `  ${PAPER_NAME}  `
  );

  assert.equal(fetchOptions.method, 'DELETE');
  assert.equal(fetchOptions.body, undefined);
  assert.equal(fetchOptions.headers, undefined);

  const parsedUrl = new URL(url, 'http://localhost');
  assert.equal(parsedUrl.pathname, '/api/papers/delete');
  assert.equal(parsedUrl.searchParams.get('paper_id'), PAPER_ID);
  assert.equal(parsedUrl.searchParams.get('confirm_name'), PAPER_NAME);
  assert.equal(parsedUrl.searchParams.get('confirm'), 'true');
});

test('SafeDeleteModal DELETE request round-trips cleanly through parsePaperDeleteRequest and evaluatePaperDeletionSafety', async () => {
  const { url, fetchOptions } = buildSafeDeleteRequest(
    {
      endpoint: '/api/papers/delete',
      method: 'DELETE',
      payloadKey: 'paper_id',
      id: PAPER_ID,
      extraPayload: { confirm: true },
    },
    PAPER_NAME
  );

  const req = new Request(`http://localhost${url}`, fetchOptions);
  const parsed = await parsePaperDeleteRequest(req);

  assert.deepEqual(parsed, {
    ok: true,
    paper_id: PAPER_ID,
    confirm: true,
    confirm_name: PAPER_NAME,
  });

  const safety = evaluatePaperDeletionSafety({
    paper: { id: PAPER_ID, title: PAPER_NAME, original_filename: PAPER_NAME, is_published: false },
    confirmName: parsed.confirm_name,
  });
  assert.equal(safety.allowed, true);
});

test('parsePaperDeleteRequest preserves JSON body support for POST and DELETE-with-body', async () => {
  const postDraftReq = new Request('http://localhost/api/papers/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paper_id: PAPER_ID, confirm: true }),
  });
  const postDraftParsed = await parsePaperDeleteRequest(postDraftReq);
  assert.deepEqual(postDraftParsed, {
    ok: true,
    paper_id: PAPER_ID,
    confirm: true,
    confirm_name: undefined,
  });

  const deleteJsonReq = new Request('http://localhost/api/papers/delete', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paper_id: PAPER_ID, confirm: true, confirm_name: PAPER_NAME }),
  });
  const deleteJsonParsed = await parsePaperDeleteRequest(deleteJsonReq);
  assert.deepEqual(deleteJsonParsed, {
    ok: true,
    paper_id: PAPER_ID,
    confirm: true,
    confirm_name: PAPER_NAME,
  });
});

test('parsePaperDeleteRequest rejects malformed JSON and empty POST bodies', async () => {
  const badJsonReq = new Request('http://localhost/api/papers/delete', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: '{not-valid-json',
  });
  const badJsonRes = await parsePaperDeleteRequest(badJsonReq);
  assert.equal(badJsonRes.ok, false);
  assert.equal(badJsonRes.status, 400);
  assert.equal(badJsonRes.error, 'Invalid JSON request body.');

  const emptyPostReq = new Request('http://localhost/api/papers/delete', {
    method: 'POST',
  });
  const emptyPostRes = await parsePaperDeleteRequest(emptyPostReq);
  assert.equal(emptyPostRes.ok, false);
  assert.equal(emptyPostRes.status, 400);
  assert.equal(emptyPostRes.error, 'Invalid JSON request body.');
});
