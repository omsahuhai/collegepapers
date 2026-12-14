import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') {
      return { shortCircuit: true, url: 'data:text/javascript,export default {};' };
    }
    if (specifier === '../supabase.js' && context.parentURL?.includes('institution-logo-storage.js')) {
      return { shortCircuit: true, url: 'data:text/javascript,export const supabase = {};' };
    }
    return nextResolve(specifier, context);
  },
});

const {
  MAX_INSTITUTION_LOGO_BYTES,
  buildInstitutionLogoObjectPath,
  buildInstitutionLogoPublicUrl,
  computeSquareCropSourceRect,
  detectInstitutionLogoFormat,
  extractManagedLogoObjectPath,
  validateInstitutionLogoBuffer,
  validateInstitutionLogoUrlInput,
} = await import('../../lib/admin/institution-logo-guards.js');

const {
  replaceInstitutionLogoWithRollback,
} = await import('../../lib/admin/institution-logo-storage.js');

const { buildInstitutionDiffRows } = await import(
  '../../app/admin/(panel)/institutions/institutionHelpers.js'
);

const {
  buildRealDataSnapshotFromData,
  diffRealDataSnapshots,
  partitionRealVsTestDataset,
} = await import('../../scripts/lib/real-data-guards.mjs');

const {
  assertSafeDeleteManifest,
  isTestLogoObjectPath,
} = await import('../../scripts/lib/safe-test-cleanup.mjs');

const SUPABASE_URL = 'https://inwwoxirmmmhtjpdeflm.supabase.co';

function makePngBytes(totalLength = 64) {
  const buf = new Uint8Array(totalLength);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return buf;
}

function makeJpegBytes(totalLength = 64) {
  const buf = new Uint8Array(totalLength);
  buf.set([0xff, 0xd8, 0xff, 0xe0], 0);
  return buf;
}

function makeWebpBytes(totalLength = 64) {
  const buf = new Uint8Array(totalLength);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return buf;
}

test('detectInstitutionLogoFormat accepts valid PNG, JPEG, WebP and rejects SVG, PDF, GIF, HTML, truncated', () => {
  assert.deepEqual(detectInstitutionLogoFormat(makePngBytes()), {
    ok: true,
    mimeType: 'image/png',
    ext: 'png',
  });
  assert.deepEqual(detectInstitutionLogoFormat(makeJpegBytes()), {
    ok: true,
    mimeType: 'image/jpeg',
    ext: 'jpg',
  });
  assert.deepEqual(detectInstitutionLogoFormat(makeWebpBytes()), {
    ok: true,
    mimeType: 'image/webp',
    ext: 'webp',
  });

  const enc = new TextEncoder();
  for (const invalid of [
    enc.encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    enc.encode('<?xml version="1.0"?><svg></svg>'),
    enc.encode('<html><script>alert(1)</script></html>'),
    enc.encode('%PDF-1.4\n'),
    enc.encode('GIF89a\x01\x00'),
    new Uint8Array([0x89, 0x50, 0x4e]), // truncated PNG
    new Uint8Array([0xff, 0xd8]), // truncated JPEG
    new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42]), // truncated WebP
    new Uint8Array(0),
  ]) {
    const res = detectInstitutionLogoFormat(invalid);
    assert.equal(res.ok, false);
  }
});

test('validateInstitutionLogoBuffer enforces strict 0, 51200, 51201 byte bounds and MIME consistency', () => {
  const emptyRes = validateInstitutionLogoBuffer({
    bytes: new Uint8Array(0),
    declaredMimeType: 'image/png',
  });
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.status, 400);

  const exactRes = validateInstitutionLogoBuffer({
    bytes: makePngBytes(MAX_INSTITUTION_LOGO_BYTES),
    declaredMimeType: 'image/png',
  });
  assert.equal(exactRes.ok, true);
  assert.equal(exactRes.sizeBytes, 51200);
  assert.equal(exactRes.mimeType, 'image/png');

  const overRes = validateInstitutionLogoBuffer({
    bytes: makePngBytes(MAX_INSTITUTION_LOGO_BYTES + 1),
    declaredMimeType: 'image/png',
  });
  assert.equal(overRes.ok, false);
  assert.equal(overRes.status, 400);

  // Polyglot / MIME mismatch checks
  const svgClaimOnPng = validateInstitutionLogoBuffer({
    bytes: makePngBytes(128),
    declaredMimeType: 'image/svg+xml',
  });
  assert.equal(svgClaimOnPng.ok, false);
  assert.equal(svgClaimOnPng.status, 400);

  const jpegClaimOnPng = validateInstitutionLogoBuffer({
    bytes: makePngBytes(128),
    declaredMimeType: 'image/jpeg',
  });
  assert.equal(jpegClaimOnPng.ok, false);

  const imageJpgAlias = validateInstitutionLogoBuffer({
    bytes: makeJpegBytes(128),
    declaredMimeType: 'image/jpg; charset=binary',
  });
  assert.equal(imageJpgAlias.ok, true);
  assert.equal(imageJpgAlias.mimeType, 'image/jpeg');

  const octetStreamOk = validateInstitutionLogoBuffer({
    bytes: makeWebpBytes(128),
    declaredMimeType: 'application/octet-stream',
  });
  assert.equal(octetStreamOk.ok, true);
  assert.equal(octetStreamOk.mimeType, 'image/webp');

  const pngArrayBufferOk = validateInstitutionLogoBuffer({
    bytes: makePngBytes(128).buffer,
    declaredMimeType: 'image/png',
  });
  assert.equal(pngArrayBufferOk.ok, true);
  assert.equal(pngArrayBufferOk.mimeType, 'image/png');
});

test('extractManagedLogoObjectPath accepts managed URLs and rejects cross-origin, traversal, and query anomalies', () => {
  const objectPath = buildInstitutionLogoObjectPath('prsu', '550e8400-e29b-41d4-a716-446655440000', 'png');
  assert.equal(objectPath, 'prsu/550e8400-e29b-41d4-a716-446655440000.png');
  const publicUrl = buildInstitutionLogoPublicUrl(SUPABASE_URL, objectPath);
  assert.equal(
    publicUrl,
    `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/550e8400-e29b-41d4-a716-446655440000.png`
  );

  assert.equal(
    extractManagedLogoObjectPath(`${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/abc.png`, SUPABASE_URL),
    'prsu/abc.png'
  );

  for (const badUrl of [
    null,
    '',
    'https://evil.example/storage/v1/object/public/institution-logos/prsu/abc.png',
    `${SUPABASE_URL}/storage/v1/object/public/papers/prsu/abc.png`,
    `${SUPABASE_URL}/storage/v1/object/sign/institution-logos/prsu/abc.png`,
    `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/../other.png`,
    `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/%2e%2e/other.png`,
    `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/abc.png?download=1`,
    `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/abc.png#frag`,
    `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/nested/abc.png`,
    'https://cdn.example.edu.in/logo.png',
  ]) {
    assert.equal(extractManagedLogoObjectPath(badUrl, SUPABASE_URL), null);
  }

  assert.throws(() => buildInstitutionLogoObjectPath('../bad', 'uuid', 'png'));
  assert.throws(() => buildInstitutionLogoObjectPath('prsu', '../uuid', 'png'));
  assert.throws(() => buildInstitutionLogoObjectPath('prsu', 'uuid', 'svg'));
});

test('validateInstitutionLogoUrlInput permits null/empty/managed/https and rejects javascript/data/http URLs', () => {
  assert.deepEqual(validateInstitutionLogoUrlInput(null, SUPABASE_URL), { ok: true, value: null });
  assert.deepEqual(validateInstitutionLogoUrlInput('  ', SUPABASE_URL), { ok: true, value: null });

  const managed = `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/a.png`;
  assert.deepEqual(validateInstitutionLogoUrlInput(managed, SUPABASE_URL), {
    ok: true,
    value: managed,
  });

  const httpsExternal = 'https://example.edu.in/assets/crest.png';
  assert.deepEqual(validateInstitutionLogoUrlInput(httpsExternal, SUPABASE_URL), {
    ok: true,
    value: httpsExternal,
  });

  for (const bad of [
    'javascript:alert(1)',
    'data:image/svg+xml;utf8,<svg></svg>',
    'http://evil.example/logo.png',
    'https://example.edu.in/logo with space.png',
    `https://example.edu.in/${'a'.repeat(2050)}.png`,
  ]) {
    assert.equal(validateInstitutionLogoUrlInput(bad, SUPABASE_URL).ok, false);
  }
});

test('computeSquareCropSourceRect always produces strictly 1:1 clamped integer source rectangles', () => {
  const landscape = computeSquareCropSourceRect({
    naturalWidth: 800,
    naturalHeight: 600,
    zoom: 1,
    offsetXRatio: 0,
    offsetYRatio: 0,
  });
  assert.deepEqual(landscape, { sx: 100, sy: 0, size: 600 });

  const portrait = computeSquareCropSourceRect({
    naturalWidth: 500,
    naturalHeight: 900,
    zoom: 2,
    offsetXRatio: 1,
    offsetYRatio: -1,
  });
  assert.equal(portrait.size, 250);
  assert.equal(portrait.sx, 250);
  assert.equal(portrait.sy, 0);
  assert.ok(portrait.sx + portrait.size <= 500);
  assert.ok(portrait.sy + portrait.size <= 900);

  // Out-of-range zoom and offsets stay strictly clamped
  const clamped = computeSquareCropSourceRect({
    naturalWidth: 300,
    naturalHeight: 400,
    zoom: 99,
    offsetXRatio: -5,
    offsetYRatio: 5,
  });
  assert.ok(clamped.size >= 1);
  assert.equal(clamped.sx, 0);
  assert.equal(clamped.sx + clamped.size <= 300, true);
  assert.equal(clamped.sy + clamped.size <= 400, true);

  assert.deepEqual(
    computeSquareCropSourceRect({ naturalWidth: 512, naturalHeight: 512, zoom: 1, offsetXRatio: 0, offsetYRatio: 0 }),
    { sx: 0, sy: 0, size: 512 }
  );
  assert.throws(() => computeSquareCropSourceRect({ naturalWidth: 0, naturalHeight: 100 }));
  assert.throws(() => computeSquareCropSourceRect({ naturalWidth: 100, naturalHeight: -5 }));
});

test('buildInstitutionDiffRows detects staged logo upload and logo removal', () => {
  const existing = {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'prsu',
    name: 'PRSU',
    short_name: 'PRSU',
    institution_type: 'university',
    district: 'Raipur',
    state: 'Chhattisgarh',
    country_code: 'IN',
    website_url: null,
    address: null,
    logo_url: `${SUPABASE_URL}/storage/v1/object/public/institution-logos/prsu/old.png`,
    is_active: true,
  };
  const draft = { ...existing };

  const uploadDiff = buildInstitutionDiffRows(existing, draft, {
    pendingLogoFile: { name: 'new-crest.png', size: 12345 },
    removeLogo: false,
  });
  const uploadLogoRow = uploadDiff.find((r) => r.key === 'logo_url');
  assert.equal(uploadLogoRow.changed, true);
  assert.match(uploadLogoRow.afterDisplay, /new-crest\.png/);

  const removeDiff = buildInstitutionDiffRows(existing, draft, {
    pendingLogoFile: null,
    removeLogo: true,
  });
  const removeLogoRow = removeDiff.find((r) => r.key === 'logo_url');
  assert.equal(removeLogoRow.changed, true);
  assert.equal(removeLogoRow.afterDisplay, 'Remove logo');

  const unchangedDiff = buildInstitutionDiffRows(existing, draft);
  assert.equal(unchangedDiff.some((r) => r.changed), false);
});

test('replaceInstitutionLogoWithRollback deletes newly uploaded object if DB update fails and preserves prior logo', async () => {
  const removedPaths = [];
  const uploadedPaths = [];
  const oldUrl = `${SUPABASE_URL}/storage/v1/object/public/institution-logos/test-inst/old.png`;

  const mockSupabase = {
    storage: {
      from(bucket) {
        assert.equal(bucket, 'institution-logos');
        return {
          async upload(path) {
            uploadedPaths.push(path);
            return { error: null };
          },
          async remove(paths) {
            removedPaths.push(...paths);
            return { error: null };
          },
        };
      },
    },
    from(table) {
      assert.equal(table, 'institutions');
      return {
        update() {
          return {
            eq() {
              return {
                select() {
                  return {
                    async single() {
                      return { data: null, error: { message: 'simulated DB write failure' } };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const result = await replaceInstitutionLogoWithRollback({
    existing: { id: '11111111-1111-4111-8111-111111111111', code: 'test-inst', logo_url: oldUrl },
    buffer: makePngBytes(128),
    mimeType: 'image/png',
    ext: 'png',
    uuid: '550e8400-e29b-41d4-a716-446655440000',
    supabaseClient: mockSupabase,
    supabaseUrl: SUPABASE_URL,
  });

  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, true);
  assert.deepEqual(uploadedPaths, ['test-inst/550e8400-e29b-41d4-a716-446655440000.png']);
  assert.deepEqual(removedPaths, ['test-inst/550e8400-e29b-41d4-a716-446655440000.png']);
});

test('real-data guards and safe cleanup protect real institution-logos objects and isolate TEST_ logos', () => {
  assert.equal(isTestLogoObjectPath('test-uni/abc.png'), true);
  assert.equal(isTestLogoObjectPath('prsu/abc.png'), false);

  assert.throws(
    () =>
      assertSafeDeleteManifest({
        logoStoragePaths: ['prsu/abc.png'],
      }),
    /SAFE CLEANUP ABORTED/
  );

  const { realLogoStorage, testLogoStorage } = partitionRealVsTestDataset(
    { institutions: [] },
    [],
    [
      { path: 'prsu/real.png', size: 4200, mimetype: 'image/png' },
      { path: 'test-uni/temp.png', size: 1200, mimetype: 'image/png' },
    ],
    SUPABASE_URL
  );
  assert.equal(realLogoStorage.length, 1);
  assert.equal(realLogoStorage[0].path, 'prsu/real.png');
  assert.equal(testLogoStorage.length, 1);
  assert.equal(testLogoStorage[0].path, 'test-uni/temp.png');

  const before = buildRealDataSnapshotFromData(
    { institutions: [] },
    [],
    [{ path: 'prsu/real.png', size: 4200, mimetype: 'image/png' }],
    SUPABASE_URL
  );
  const afterTestOnly = buildRealDataSnapshotFromData(
    { institutions: [] },
    [],
    [
      { path: 'prsu/real.png', size: 4200, mimetype: 'image/png' },
      { path: 'test-uni/temp.png', size: 1200, mimetype: 'image/png' },
    ],
    SUPABASE_URL
  );
  assert.deepEqual(diffRealDataSnapshots(before, afterTestOnly), []);

  const afterRealChanged = buildRealDataSnapshotFromData(
    { institutions: [] },
    [],
    [{ path: 'prsu/real.png', size: 5000, mimetype: 'image/png' }],
    SUPABASE_URL
  );
  const diffs = diffRealDataSnapshots(before, afterRealChanged);
  assert.equal(diffs.some((d) => d.table === 'storage:institution-logos'), true);
});
