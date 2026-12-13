import type { APIRoute } from 'astro';
import { changeAdminOrder } from '../../../../modules/orders/server';
import { adminResponseHeaders } from '../../../../modules/identity/server';

export const prerender = false;

export const POST: APIRoute = async ({ request, params }) => {
  const headers = adminResponseHeaders();
  let input: unknown;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error('Missing body.');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return Response.json(
          { message: 'Request is too large.' },
          { status: 413, headers },
        );
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    input = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return Response.json(
      { message: 'Send a valid order update.' },
      { status: 400, headers },
    );
  }

  try {
    const result = await changeAdminOrder(request, params.id ?? '', input);
    if (!result.ok) {
      const status =
        result.code === 'unauthorised'
          ? 403
          : result.code === 'missing'
            ? 404
            : result.code === 'invalid-transition'
              ? 409
              : 400;
      const message =
        result.code === 'invalid-transition'
          ? 'That order status change is not allowed.'
          : result.code === 'missing'
            ? 'This order could not be found.'
            : result.code === 'unauthorised'
              ? 'Sign in again to update this order.'
              : 'Review the order update and try again.';
      return Response.json({ message }, { status, headers });
    }
    return Response.json({ status: result.status }, { headers });
  } catch (error) {
    console.error(
      'Order update failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'The order update could not be saved. Try again.' },
      { status: 503, headers },
    );
  }
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'POST' } });
