import type { APIRoute } from 'astro';
import { adminResponseHeaders } from '../../../modules/identity/server';
import { changeDailyProductionCapacity } from '../../../modules/production/server';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const headers = adminResponseHeaders();
  try {
    const form = await request.formData();
    const result = await changeDailyProductionCapacity(request, {
      businessDate: form.get('businessDate'),
      dailyLimit: Number(form.get('dailyLimit')),
    });
    if (!result.ok)
      return Response.json(
        { message: result.code },
        { status: result.code === 'unauthorised' ? 403 : 422, headers },
      );
    const location = new URL('/admin/production/', request.url);
    location.searchParams.set('date', result.businessDate);
    location.searchParams.set('capacity', 'saved');
    headers.set('location', location.toString());
    return new Response(null, { status: 303, headers });
  } catch (error) {
    console.error(
      'Production capacity change failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return Response.json(
      { message: 'Production capacity could not be saved.' },
      { status: 503, headers },
    );
  }
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'POST' } });
