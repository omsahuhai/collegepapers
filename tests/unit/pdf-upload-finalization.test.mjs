import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { register } from 'node:module';
import { PDFDocument } from 'pdf-lib';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const incoming = 'incoming/test.pdf';
const canonical = 'question-papers/test.pdf';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
let state;

globalThis.pdfTest = {
  get state() { return state; },
  digest,
};
const stubs = {
  'next/server': `export class NextResponse extends Response { static json(data, options = {}) { return new Response(JSON.stringify(data), { status: options.status || 200, headers: { 'content-type': 'application/json' } }); } static redirect(url, options) { return new Response(null, { status: options.status, headers: { ...options.headers, location: url } }); } }`,
  'lib/supabase.js': `export const supabase = { from(name) { return globalThis.pdfTest.state.query(name); }, storage: { from() { return globalThis.pdfTest.state.storage; } }, rpc(...args) { return globalThis.pdfTest.state.rpc(...args); } };`,
  'lib/admin/session.js': `export async function requireApiAdminSession() { return { userId: 'TEST_admin' }; }`,
  'lib/feature-gate-response.js': `export async function requireFeatures() { return null; }`,
  'lib/papers-storage.js': `export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; export const PAPERS_STORAGE_BUCKET = 'papers'; export const verifyPdfMagicBytes = (b) => b.subarray(0, 5).toString() === '%PDF-'; export const computeSha256 = globalThis.pdfTest.digest; export const verifyAdminRole = async () => ({ authorized: true }); export const buildCanonicalStoragePath = (details) => { globalThis.pdfTest.state.pathDetails = details; return details.paperVariant === 'atkt' ? '${canonical.replace('.pdf', '-atkt.pdf')}' : '${canonical}'; }; export async function writeAuditLog(entry) { globalThis.pdfTest.state.audit.push(entry); }`,
};
const loaderSource = `
  const stubs = ${JSON.stringify(stubs)};
  export function resolve(specifier, context, nextResolve) {
    const key = Object.keys(stubs).find((name) => specifier === name || specifier.endsWith('/' + name));
    if (key) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[key]), shortCircuit: true };
    return nextResolve(specifier, context);
  }
`;
register(`data:text/javascript,${encodeURIComponent(loaderSource)}`);
const { POST } = await import('../../app/api/upload/finalize/route.js');
const { GET } = await import('../../app/api/download/route.js');

async function makePdf() {
  const pdf = await PDFDocument.create();
  pdf.setCreator('TEST_SECRET_CREATOR');
  pdf.addPage().drawText('TEST_ searchable question');
  return Buffer.from(await pdf.save());
}
function mock(input) {
  const paper = { id, paper_variant: 'main', storage_bucket: 'papers', storage_path: incoming, is_published: false, examination_year: 2026, examination_session: '2026', conducting_institution_id: id, original_filename: 'TEST_PRIVATE_NAME.pdf', mime_type: 'application/pdf', scheme_subject: { subject_code: 'TEST_1', subject_name: 'TEST Subject' } };
  const files = new Map([[incoming, input]]);
  const events = [];
  const result = { paper, files, events, audit: [], duplicates: [], duplicateError: null, failUpdate: false, signed: null,
    async rpc(name, payload) {
      if (name !== 'finalize_paper_variant') return { data: true, error: null };
      events.push('update');
      result.finalizePayload = payload;
      if (result.atomicDuplicate) return { data: { status: 'duplicate' }, error: null };
      if (result.failUpdate) return { data: null, error: { message: 'test failed update' } };
      Object.assign(paper, { storage_path: payload.p_canonical_path, checksum_sha256: payload.p_checksum_sha256, file_size_bytes: payload.p_file_size_bytes });
      return { data: { status: 'ok', paper: { ...paper } }, error: null };
    },
    query(name) {
      const q = { filters: [], selection: null, updateValues: null,
        select(value) { this.selection = value; return this; },
        eq(key, value) { this.filters.push([key, value]); return this; },
        neq() { return this; },
        in(key, value) { result.checkedHashes = value; return this; },
        limit() { return Promise.resolve(this.selection === 'id' ? { data: result.duplicates, error: result.duplicateError } : { data: [], error: null }); },
        update(values) { this.updateValues = values; return this; },
        single() {
          if (this.updateValues) {
            events.push('update'); result.updateFilters = this.filters;
            if (result.failUpdate) return Promise.resolve({ data: null, error: { message: 'test failed update' } });
            Object.assign(paper, this.updateValues);
            return Promise.resolve({ data: { ...paper }, error: null });
          }
          return Promise.resolve({ data: name === 'papers' ? { ...paper } : null, error: null });
        },
      }; return q;
    },
    storage: {
      download(path) { return { asStream: async () => { events.push(`download:${path}`); const bytes = files.get(path); return bytes ? { data: new Blob([bytes]).stream(), error: null } : { data: null, error: {} }; } }; },
      async upload(path, bytes, options) { events.push('upload'); result.uploadOptions = options; if (files.has(path)) return { error: { status: 409, statusCode: 'Duplicate' } }; files.set(path, Buffer.from(bytes)); return { error: null }; },
      async remove(paths) { events.push('remove'); for (const path of paths) files.delete(path); return { error: null }; },
      async createSignedUrl(path, seconds, options) { result.signed = { path, seconds, options }; return { data: { signedUrl: 'https://example.test/signed' }, error: null }; },
    },
  }; return result;
}
function request() { return { json: async () => ({ paper_id: id }) }; }

test('finalization stores sanitized bytes and their hash, then signs a clean filename', async () => {
  const input = await makePdf(); state = mock(input);
  const response = await POST(request()); assert.equal(response.status, 200);
  const clean = state.files.get(canonical); assert.ok(clean); assert.notDeepEqual(clean, input);
  assert.equal(state.paper.checksum_sha256, digest(clean)); assert.equal(state.paper.file_size_bytes, clean.length);
  assert.deepEqual(state.checkedHashes, [digest(input), digest(clean)]);
  assert.equal(state.uploadOptions.upsert, false);
  assert.equal(state.finalizePayload.p_paper_id, id);
  assert.equal(state.finalizePayload.p_incoming_path, incoming);
  assert.equal(state.finalizePayload.p_paper_variant, 'main');
  assert.equal(state.pathDetails.paperVariant, 'main');
  assert.ok(state.events.indexOf('update') < state.events.indexOf('remove'));
  assert.equal(state.files.has(incoming), false);
  assert.equal(state.audit[0].afterData.checksum_sha256, digest(clean));
  state.paper.is_published = true;
  const download = await GET({ url: `https://example.test/api/download?id=${id}&institution=${id}&category=regular` });
  assert.equal(download.status, 302); assert.equal(state.signed.seconds, 60);
  assert.equal(state.signed.path, canonical);
  assert.equal(state.signed.options.download, 'TEST_Subject_2026.pdf');
});

test('duplicates and invalid input cannot be promoted', async () => {
  const input = await makePdf(); state = mock(input); state.duplicates = [{ id: 'duplicate', storage_path: 'somewhere' }];
  assert.equal((await POST(request())).status, 409); assert.equal(state.files.has(canonical), false);
  state = mock(input); state.duplicateError = { message: 'test unavailable' };
  assert.equal((await POST(request())).status, 503); assert.equal(state.files.has(canonical), false);
  state = mock(Buffer.from('%PDF-1.4\n%%EOF'));
  assert.equal((await POST(request())).status, 400); assert.equal(state.files.has(canonical), false);
});

test('failed promotion retains source and retries matching clean object without overwriting it', async () => {
  state = mock(await makePdf()); state.failUpdate = true;
  assert.equal((await POST(request())).status, 500); assert.ok(state.files.has(incoming)); assert.ok(state.files.has(canonical));
  const clean = state.files.get(canonical); state.failUpdate = false;
  assert.equal((await POST(request())).status, 200); assert.strictEqual(state.files.get(canonical), clean);
  assert.equal(state.files.has(incoming), false);
});

test('occupied canonical object with different bytes is never overwritten or promoted', async () => {
  state = mock(await makePdf()); state.failUpdate = true;
  assert.equal((await POST(request())).status, 500);
  const occupied = Buffer.from(state.files.get(canonical));
  occupied[occupied.length - 1] ^= 1;
  state.files.set(canonical, occupied); state.failUpdate = false;
  assert.equal((await POST(request())).status, 409); assert.strictEqual(state.files.get(canonical), occupied);
  assert.equal(state.paper.storage_path, incoming); assert.equal(state.files.has(incoming), true);
});


test('ATKT finalization takes the stored variant and rejects unclassified legacy drafts', async () => {
  const input = await makePdf(); state = mock(input); state.paper.paper_variant = 'atkt';
  assert.equal((await POST(request())).status, 200);
  assert.equal(state.pathDetails.paperVariant, 'atkt');
  assert.equal(state.files.has(canonical.replace('.pdf', '-atkt.pdf')), true);
  assert.equal(state.files.has(canonical), false);
  assert.equal(state.audit[0].afterData.paper_variant, 'atkt');
  state = mock(input); state.paper.paper_variant = null;
  assert.equal((await POST(request())).status, 400);
  assert.equal(state.events.length, 0);
});


test('atomic duplicate loser cleans up its unreferenced destination and retains the draft', async () => {
  state = mock(await makePdf()); state.atomicDuplicate = true;
  assert.equal((await POST(request())).status, 409);
  assert.equal(state.files.has(canonical), false);
  assert.equal(state.files.has(incoming), true);
  assert.equal(state.paper.storage_path, incoming);
});
