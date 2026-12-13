import type { APIRoute } from 'astro';
import { changeCatalogue } from '../../../modules/catalogue/server';
import { adminResponseHeaders } from '../../../modules/identity/server';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const headers = adminResponseHeaders();
  const wantsJson = request.headers.get('accept') === 'application/json';
  try {
    const result = await changeCatalogue(request);
    if (!result.ok) {
      return wantsJson
        ? Response.json(
            { message: result.message },
            { status: result.status, headers },
          )
        : new Response(result.message, { status: result.status, headers });
    }

    const location = `${result.location}?saved=1`;
    if (wantsJson) return Response.json({ location }, { headers });
    headers.set('location', location);
    return new Response(null, { status: 303, headers });
  } catch (error) {
    console.error(
      'Catalogue change failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    const message = 'The change could not be saved. Try again.';
    return wantsJson
      ? Response.json({ message }, { status: 503, headers })
      : new Response(message, { status: 503, headers });
  }
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'POST' } });
