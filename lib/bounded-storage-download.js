export async function downloadBounded(bucket, path, limit) {
  const { data, error } = await bucket.download(path).asStream();
  if (error || !data) throw new Error('Storage download failed.');
  const reader = data.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        const error = new Error('File exceeds the size limit.');
        error.code = 'FILE_TOO_LARGE';
        throw error;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}
