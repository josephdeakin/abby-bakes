const maxMultipartRequestBytes = 8 * 1024 * 1024 + 64 * 1024;

export async function readBoundedMultipart(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data;'))
    return {
      ok: false,
      status: 415,
      message: 'Submit an image upload form.',
    } as const;
  const length = request.headers.get('content-length');
  if (
    length &&
    /^\d+$/.test(length) &&
    Number(length) > maxMultipartRequestBytes
  )
    return {
      ok: false,
      status: 413,
      message: 'The image upload is too large.',
    } as const;
  const reader = request.body?.getReader();
  if (!reader)
    return {
      ok: false,
      status: 400,
      message: 'The upload form was empty.',
    } as const;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxMultipartRequestBytes) {
        await reader.cancel();
        return {
          ok: false,
          status: 413,
          message: 'The image upload is too large.',
        } as const;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const buffered = new Request(request.url, {
      method: 'POST',
      headers: request.headers,
      body,
    });
    return { ok: true, form: await buffered.formData() } as const;
  } catch {
    return {
      ok: false,
      status: 400,
      message: 'The upload form was invalid.',
    } as const;
  }
}
