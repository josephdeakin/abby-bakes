import { defineMiddleware } from 'astro:middleware';
import {
  adminRedirect,
  adminResponseHeaders,
  readAdminSession,
} from './modules/identity/server';

export const onRequest = defineMiddleware(async (context, next) => {
  const route = context.routePattern.replace(/\/$/, '');
  const isAdmin = route === '/admin' || route.startsWith('/admin/');
  if (!isAdmin || route === '/admin/sign-in' || route === '/admin/sign-out') {
    return next();
  }
  if (context.isPrerendered) {
    throw new Error('Protected administrator routes must render on demand.');
  }

  const session = await readAdminSession(context.request.headers).catch(
    (error) => {
      console.error(
        'Unable to verify administrator access',
        error instanceof Error ? error.name : 'Unexpected error',
      );
      return null;
    },
  );
  if (!session) return adminRedirect('/admin/sign-in/');

  context.locals.admin = { email: session.user.email };
  const response = await next();
  const secured = new Response(response.body, response);
  for (const [key, value] of adminResponseHeaders()) {
    secured.headers.set(key, value);
  }
  return secured;
});
