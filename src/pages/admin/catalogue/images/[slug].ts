import type { APIRoute } from 'astro';
import { uploadProductImage } from '../../../../modules/catalogue/server';
import { adminResponseHeaders } from '../../../../modules/identity/server';

export const prerender = false;

export const POST: APIRoute = async ({ request, params }) => {
  const headers = adminResponseHeaders();
  const wantsJson = request.headers.get('accept') === 'application/json';
  try {
    const result = await uploadProductImage(request, params.slug ?? '');
    if (!result.ok && wantsJson)
      return Response.json(
        { message: result.message },
        { status: result.status, headers },
      );
    if (!result.ok)
      return new Response(result.message, { status: result.status, headers });
    if (wantsJson)
      return Response.json({ location: result.location }, { headers });
    headers.set('location', `${result.location}?uploaded=1`);
    return new Response(null, { status: 303, headers });
  } catch (error) {
    console.error(
      'Product image upload failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'The image could not be uploaded. Try again.' },
      { status: 503, headers },
    );
  }
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'POST' } });
