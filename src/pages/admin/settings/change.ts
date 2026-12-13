import type { APIRoute } from 'astro';
import { adminResponseHeaders } from '../../../modules/identity/server';
import { updateBusinessSettings } from '../../../modules/settings/server';

export const prerender = false;
export const POST: APIRoute = async ({ request }) => {
  const headers = adminResponseHeaders();
  try {
    const form = await request.formData();
    const result = await updateBusinessSettings(request, {
      contactEmail: form.get('contactEmail'),
      contactPhone: form.get('contactPhone'),
      contactAddress: form.get('contactAddress'),
      storefrontAvailable: form.get('storefrontAvailable') === 'true',
    });
    if (!result.ok) {
      if (result.code === 'unauthorised')
        return Response.json(
          { message: 'Unauthorised.' },
          { status: 403, headers },
        );
      const location = new URL('/admin/settings/?state=invalid', request.url);
      headers.set('location', location.toString());
      return new Response(null, { status: 303, headers });
    }
    headers.set(
      'location',
      new URL('/admin/settings/?state=saved', request.url).toString(),
    );
    return new Response(null, { status: 303, headers });
  } catch {
    return Response.json(
      { message: 'Business settings could not be saved.' },
      { status: 503, headers },
    );
  }
};
export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'POST' } });
