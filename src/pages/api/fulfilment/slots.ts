import type { APIRoute } from 'astro';
import { listAvailableFulfilmentSlots } from '../../../modules/fulfilment/server';
import { fulfilmentIdSchema } from '../../../modules/fulfilment/shared';

export const prerender = false;
export const GET: APIRoute = async ({ url }) => {
  const method = fulfilmentIdSchema.safeParse(url.searchParams.get('method'));
  if (!method.success)
    return Response.json(
      { message: 'Choose an available fulfilment method.' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  const slots = await listAvailableFulfilmentSlots(method.data);
  return Response.json(
    {
      slots: slots.map(({ id, businessDate, localStart, localEnd }) => ({
        id,
        businessDate,
        localStart,
        localEnd,
      })),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
};

export const ALL: APIRoute = () =>
  new Response(null, {
    status: 405,
    headers: { allow: 'GET', 'cache-control': 'no-store' },
  });
