import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFStream } from 'pdf-lib';

const METADATA = PDFName.of('Metadata');

/** Remove metadata references and visit the remaining reachable PDF objects. */
function visitReachableObjects(context, root, removeMetadata) {
  const reachableRefs = new Set();
  const visitedObjects = new Set();
  const pending = [root];

  while (pending.length > 0) {
    const object = pending.pop();
    if (!object) continue;

    if (object instanceof PDFRef) {
      if (reachableRefs.has(object)) continue;
      reachableRefs.add(object);
      const resolved = context.lookup(object);
      if (!resolved) throw new Error('PDF contains an unresolved object reference.');
      pending.push(resolved);
      continue;
    }

    if (visitedObjects.has(object)) continue;
    visitedObjects.add(object);

    const dictionary = object instanceof PDFStream ? object.dict : object;
    if (dictionary instanceof PDFDict) {
      if (dictionary.has(METADATA)) {
        if (!removeMetadata) throw new Error('PDF metadata remains after cleanup.');
        dictionary.delete(METADATA);
      }
      for (const [, value] of dictionary.entries()) pending.push(value);
    } else if (object instanceof PDFArray) {
      for (let index = 0; index < object.size(); index += 1) {
        pending.push(object.get(index));
      }
    }
  }
  return reachableRefs;
}

/** Rewrite a PDF without its document information or standard metadata streams. */
export async function sanitizePdf(inputBytes) {
  const document = await PDFDocument.load(inputBytes, {
    updateMetadata: false,
    throwOnInvalidObject: true,
  });
  const pageCount = document.getPageCount();
  if (pageCount === 0) throw new Error('PDF contains no pages.');

  delete document.context.trailerInfo.Info;
  const reachableRefs = visitReachableObjects(document.context, document.context.trailerInfo.Root, true);
  for (const [ref] of document.context.enumerateIndirectObjects()) {
    if (!reachableRefs.has(ref)) document.context.delete(ref);
  }

  const output = await document.save({ useObjectStreams: false, updateFieldAppearances: false });
  const verified = await PDFDocument.load(output, {
    updateMetadata: false,
    throwOnInvalidObject: true,
  });
  if (verified.getPageCount() !== pageCount || verified.context.trailerInfo.Info) {
    throw new Error('PDF cleanup verification failed.');
  }
  visitReachableObjects(verified.context, verified.context.trailerInfo.Root, false);
  return Buffer.from(output);
}
