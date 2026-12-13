import type { APIRoute } from 'astro';
import { adminResponseHeaders } from '../../../modules/identity/server';
import { changeFulfilmentOptions } from '../../../modules/fulfilment/server';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const headers = adminResponseHeaders();
  try {
    const result = await changeFulfilmentOptions(request);
    if (!result.ok)
      return Response.json(
        { message: result.message },
        { status: result.status, headers },
      );
    return Response.json(
      { location: `${result.location}?saved=1` },
      { headers },
    );
  } catch (error) {
    console.error(
      'Fulfilment settings change failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'Settings could not be saved. Try again.' },
      { status: 503, headers },
    );
  }
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'POST' } });
