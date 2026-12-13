import type { APIRoute } from 'astro';
import { readProductImage } from '../../modules/catalogue/server';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  try {
    const image = await readProductImage(params.key ?? '');
    if (!image) return new Response(null, { status: 404 });
    return new Response(Buffer.from(image), {
      headers: {
        'cache-control': 'public, max-age=31536000, immutable',
        'content-length': String(image.byteLength),
        'content-type': 'image/webp',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    console.error(
      'Product image read failed',
      error instanceof Error ? error.name : 'Unexpected error',
    );
    return new Response(null, { status: 503 });
  }
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { allow: 'GET' } });
