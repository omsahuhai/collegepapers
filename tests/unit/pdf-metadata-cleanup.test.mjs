import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { extractText } from 'unpdf';
import { sanitizePdf } from '../../lib/sanitize-pdf.js';

async function fixture() {
  const pdf = await PDFDocument.create();
  pdf.setTitle('TEST_PRIVATE_INFO');
  pdf.getInfoDict().set(PDFName.of('Custom'), PDFString.of('TEST_PRIVATE_CUSTOM'));
  const metadata = pdf.context.register(pdf.context.stream('TEST_PRIVATE_XMP', { Type: 'Metadata', Subtype: 'XML' }));
  pdf.catalog.set(PDFName.of('Metadata'), metadata);
  for (const text of ['TEST_ Question one', 'TEST_ Question two']) {
    const page = pdf.addPage([500, 700]);
    page.drawText(text, { x: 35, y: 600 });
  }
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

test('PDF rewrite removes source metadata and preserves searchable questions', async () => {
  const input = await fixture();
  const output = await sanitizePdf(input);
  assert.deepEqual(await sanitizePdf(input), output);
  const before = await extractText(Uint8Array.from(input));
  const after = await extractText(Uint8Array.from(output));
  assert.deepEqual(after, before);
  assert.equal(after.totalPages, 2);
  assert.match(after.text.join(' '), /TEST_ Question one/);
  assert.match(after.text.join(' '), /TEST_ Question two/);
  const pdf = await PDFDocument.load(output, { updateMetadata: false });
  assert.equal(pdf.context.trailerInfo.Info, undefined);
  assert.equal(pdf.catalog.get(PDFName.of('Metadata')), undefined);
  for (const marker of ['TEST_PRIVATE_INFO', 'TEST_PRIVATE_CUSTOM', 'TEST_PRIVATE_XMP']) {
    assert.equal(output.includes(Buffer.from(marker)), false);
  }
});

test('PDF rewrite rejects malformed input and zero-page PDFs', async () => {
  await assert.rejects(sanitizePdf(Buffer.from('%PDF-1.4\n%%EOF')));
  const empty = await PDFDocument.create();
  await assert.rejects(sanitizePdf(await empty.save({ addDefaultPage: false })));
});
