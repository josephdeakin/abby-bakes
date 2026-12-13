import type { APIRoute } from 'astro';
import { readOrderConfirmation } from '../../../modules/orders/server';

export const prerender = false;
export const GET: APIRoute = async ({ url }) => {
  const token = url.searchParams.get('token') ?? '';
  const order = await readOrderConfirmation(token);
  const headers = {
    'cache-control': 'private, no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  };
  return order
    ? Response.json(order, { headers })
    : Response.json(
        { message: 'No order was found for this confirmation link.' },
        { status: 404, headers },
      );
};

export const ALL: APIRoute = () =>
  new Response(null, {
    status: 405,
    headers: {
      allow: 'GET',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  });
