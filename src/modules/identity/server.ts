import { isIP } from 'node:net';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { z } from 'zod';
import { getDatabase } from '../../infrastructure/db/connection.server.ts';
import {
  credentialsSchema,
  passwordMinimum,
  passwordMaximum,
} from './credentials.server.ts';
import * as schema from './schema.ts';

const configSchema = z.object({
  origin: z.url().refine((value) => {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return (
      value === url.origin &&
      (url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
    );
  }),
  secret: z.string().min(32),
});

const authPath = '/admin/auth';
const ipHeader = 'x-abby-bakes-client-ip';

function createAdminAuth(origin: string, secret: string) {
  return betterAuth({
    baseURL: origin,
    basePath: authPath,
    secret,
    trustedOrigins: [origin],
    database: drizzleAdapter(getDatabase(), { provider: 'pg', schema }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: passwordMinimum,
      maxPasswordLength: passwordMaximum,
    },
    user: { modelName: 'identity_users' },
    account: { modelName: 'identity_accounts' },
    verification: { modelName: 'identity_verifications' },
    session: {
      modelName: 'identity_sessions',
      expiresIn: 8 * 60 * 60,
      disableSessionRefresh: true,
    },
    advanced: {
      cookiePrefix: 'abby-admin',
      useSecureCookies: origin.startsWith('https:'),
      defaultCookieAttributes: { path: '/admin', sameSite: 'strict' },
      ipAddress: { ipAddressHeaders: [ipHeader] },
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      modelName: 'identity_rate_limits',
      customRules: { '/sign-in/email': { window: 60, max: 5 } },
    },
    logger: {
      level: 'error',
      log() {
        console.error(
          'Better Auth reported an administrator authentication error.',
        );
      },
    },
    onAPIError: {
      onError(error) {
        if (
          !(error instanceof Error) ||
          error.name !== 'APIError' ||
          ('statusCode' in error && Number(error.statusCode) >= 500)
        ) {
          console.error('Administrator authentication request failed.');
        }
      },
    },
  });
}

let auth: ReturnType<typeof createAdminAuth> | undefined;

function readAuthConfiguration() {
  return configSchema.safeParse({
    origin: process.env.ADMIN_ORIGIN,
    secret: process.env.BETTER_AUTH_SECRET,
  });
}

export function adminAuthAvailable() {
  return readAuthConfiguration().success;
}

export async function readAdminSession(headers: Headers) {
  const config = readAuthConfiguration();
  if (!config.success || !headers.has('cookie')) return null;
  auth ??= createAdminAuth(config.data.origin, config.data.secret);
  return auth.api.getSession({ headers });
}

export function readAdminMutationSession(request: Request) {
  const config = readAuthConfiguration();
  if (
    request.method !== 'POST' ||
    !config.success ||
    request.headers.get('origin') !== config.data.origin
  ) {
    return null;
  }
  return readAdminSession(request.headers);
}

function authRequest(
  request: Request,
  clientAddress: string,
  config: z.infer<typeof configSchema>,
  path: '/sign-in/email' | '/sign-out',
  body?: z.infer<typeof credentialsSchema>,
) {
  const { origin, secret } = config;

  const headers = new Headers({ origin });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  if (isIP(clientAddress)) headers.set(ipHeader, clientAddress);
  if (body) headers.set('content-type', 'application/json');
  auth ??= createAdminAuth(origin, secret);
  return auth.handler(
    new Request(new URL(authPath + path, origin), {
      method: 'POST',
      headers,
      body: body && JSON.stringify(body),
    }),
  );
}

async function readCredentials(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0] !==
    'application/x-www-form-urlencoded'
  )
    return;
  const reader = request.body?.getReader();
  if (!reader) return;
  // Bound browser input before decoding, including requests without Content-Length.
  const decoder = new TextDecoder();
  let encoded = '';
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 4096) {
      await reader.cancel();
      return;
    }
    encoded += decoder.decode(value, { stream: true });
  }
  const fields = new URLSearchParams(encoded + decoder.decode());
  const parsed = credentialsSchema.safeParse({
    email: fields.get('email'),
    password: fields.get('password'),
  });
  return parsed.success ? parsed.data : undefined;
}

export async function signInAdmin(request: Request, clientAddress: string) {
  const config = readAuthConfiguration();
  if (!config.success) return new Response(null, { status: 503 });
  if (request.headers.get('origin') !== config.data.origin) {
    return new Response(null, { status: 403 });
  }
  const credentials = await readCredentials(request);
  if (!credentials) return new Response(null, { status: 400 });
  return authRequest(
    request,
    clientAddress,
    config.data,
    '/sign-in/email',
    credentials,
  );
}

export async function signOutAdmin(request: Request, clientAddress: string) {
  const config = readAuthConfiguration();
  if (!config.success) return new Response(null, { status: 503 });
  if (request.headers.get('origin') !== config.data.origin) {
    return new Response(null, { status: 403 });
  }
  if (!(await readAdminSession(request.headers))) {
    return new Response(null, { status: 401 });
  }
  return authRequest(request, clientAddress, config.data, '/sign-out');
}

export function adminResponseHeaders(authResponse?: Response) {
  const headers = new Headers({
    'cache-control': 'no-store',
    // Native form POSTs need an Origin header. Forward referrers only within this site.
    'referrer-policy': 'same-origin',
    'x-robots-tag': 'noindex, nofollow',
    'x-frame-options': 'DENY',
    'content-security-policy': "frame-ancestors 'none'; form-action 'self'",
  });
  for (const cookie of authResponse?.headers.getSetCookie() ?? []) {
    headers.append('set-cookie', cookie);
  }
  return headers;
}

export function adminRedirect(
  location: '/admin/' | '/admin/sign-in/',
  authResponse?: Response,
) {
  const headers = adminResponseHeaders(authResponse);
  headers.set('location', location);
  return new Response(null, { status: 303, headers });
}
