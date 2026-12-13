import type { APIRoute } from 'astro';
import { handleBasketQuote } from '../../../modules/basket/server';

export const prerender = false;
export const POST: APIRoute = ({ request }) => handleBasketQuote(request);
