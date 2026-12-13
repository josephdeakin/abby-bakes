export async function readUrlEncodedForm(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0] !==
    'application/x-www-form-urlencoded'
  ) {
    return {
      ok: false,
      status: 415,
      message: 'Submit a URL-encoded form.',
    } as const;
  }
  const reader = request.body?.getReader();
  if (!reader)
    return { ok: false, status: 400, message: 'The form was empty.' } as const;
  const decoder = new TextDecoder();
  let payload = '';
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32_768) {
        await reader.cancel();
        return {
          ok: false,
          status: 400,
          message: 'The form was too large.',
        } as const;
      }
      payload += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return {
    ok: true,
    fields: new URLSearchParams(payload + decoder.decode()),
  } as const;
}
