import type { APIRoute } from 'astro';
import {
  adminRedirect,
  adminResponseHeaders,
  signOutAdmin,
} from '../../modules/identity/server';

export const prerender = false;

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    const response = await signOutAdmin(request, clientAddress);
    if (response.ok) return adminRedirect('/admin/sign-in/', response);
    return new Response(null, {
      status: response.status,
      headers: adminResponseHeaders(),
    });
  } catch (error) {
    console.error(
      'Administrator sign-out failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return new Response(null, { status: 503, headers: adminResponseHeaders() });
  }
};

export const ALL: APIRoute = () => {
  const headers = adminResponseHeaders();
  headers.set('allow', 'POST');
  return new Response(null, { status: 405, headers });
};
