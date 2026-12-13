import type { APIRoute } from 'astro';
import { submitPersistentCheckout } from '../../modules/orders/server';
import { createConfiguredStripeSession } from '../../modules/payments/server';

export const prerender = false;
export const POST: APIRoute = ({ request }) =>
  submitPersistentCheckout(request, createConfiguredStripeSession);

export const ALL: APIRoute = () =>
  new Response(null, {
    status: 405,
    headers: { allow: 'POST', 'cache-control': 'no-store' },
  });
