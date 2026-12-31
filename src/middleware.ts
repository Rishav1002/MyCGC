import { NextResponse, type NextRequest } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { applySecurityHeaders } from '@/lib/security-headers';

const SESSION_COOKIE_NAME = 'my_cgc_session';

async function shortCookieHash(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getExpectedOriginInfo(req: NextRequest): {
  hosts: Set<string>;
  origins: Set<string>;
  strictEnvAllowlist: boolean;
} {
  const hosts = new Set<string>();
  const origins = new Set<string>();
  const isProd = process.env.NODE_ENV === 'production';

  const allowedOriginEnv = process.env.ALLOWED_ORIGIN?.trim();
  const vercelProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();

  if (isProd && allowedOriginEnv) {
    try {
      const envUrl = new URL(allowedOriginEnv);
      hosts.add(envUrl.host.toLowerCase());
      origins.add(envUrl.origin.toLowerCase());
    } catch {
      // Ignore malformed env override
    }
    if (vercelProdHost) {
      const cleanHost = vercelProdHost.replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
      if (cleanHost) {
        hosts.add(cleanHost);
        origins.add(`https://${cleanHost}`);
      }
    }
    if (origins.size > 0) {
      return { hosts, origins, strictEnvAllowlist: true };
    }
  }

  const addHost = (rawHost: string | undefined) => {
    const h = rawHost?.trim().toLowerCase();
    if (!h) return;
    hosts.add(h);
    origins.add(`https://${h}`);
    if (!isProd) {
      origins.add(`http://${h}`);
    }
  };

  addHost(req.headers.get('x-forwarded-host')?.split(',')[0]);
  addHost(req.headers.get('host') ?? undefined);

  try {
    const reqUrl = new URL(req.url);
    hosts.add(reqUrl.host.toLowerCase());
    if (!isProd || reqUrl.protocol === 'https:') {
      origins.add(reqUrl.origin.toLowerCase());
    }
  } catch {
    // Ignore invalid request URL
  }

  if (allowedOriginEnv) {
    try {
      const envUrl = new URL(allowedOriginEnv);
      hosts.add(envUrl.host.toLowerCase());
      origins.add(envUrl.origin.toLowerCase());
    } catch {
      // Ignore malformed env override
    }
  }

  return { hosts, origins, strictEnvAllowlist: false };
}

function isSameOriginRequest(req: NextRequest): boolean {
  const { hosts, origins } = getExpectedOriginInfo(req);
  if (hosts.size === 0 || origins.size === 0) return false;
  const isProd = process.env.NODE_ENV === 'production';

  const matches = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (isProd) {
        return origins.has(parsed.origin.toLowerCase());
      }
      return hosts.has(parsed.host.toLowerCase());
    } catch {
      return false;
    }
  };

  const origin = req.headers.get('origin')?.trim();
  if (origin) {
    return matches(origin);
  }

  const referer = req.headers.get('referer')?.trim();
  if (referer) {
    return matches(referer);
  }

  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/api/portal')) {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      if (!isSameOriginRequest(req)) {
        return applySecurityHeaders(
          NextResponse.json(
            { error: 'Cross-origin request blocked.' },
            { status: 403 },
          ),
        );
      }
    }

    if (pathname !== '/api/portal/logout') {
      const ip = getClientIp(req);
      const sessionCookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
      const hasSessionCookie = Boolean(sessionCookieVal);
      const isAuthCheck = pathname === '/api/portal/sync' || pathname === '/api/portal/verify';

      if (!hasSessionCookie && isAuthCheck && req.method === 'POST') {
        const rl = await checkRateLimit({
          key: `login:${ip}`,
          limit: 10,
          windowSeconds: 900,
        });
        if (!rl.allowed) {
          const res = NextResponse.json(
            { error: 'Too many requests. Please wait a moment and try again.' },
            { status: 429 },
          );
          res.headers.set('Retry-After', String(rl.retryAfterSeconds));
          return applySecurityHeaders(res);
        }
      } else if (sessionCookieVal) {
        // Key authenticated requests by hashed session cookie + coarser shared-NAT IP ceiling
        const sessHash = await shortCookieHash(sessionCookieVal);
        const [sessRl, ipRl] = await Promise.all([
          checkRateLimit({ key: `api:s:${sessHash}`, limit: 45, windowSeconds: 60 }),
          checkRateLimit({ key: `api:ip:${ip}`, limit: 120, windowSeconds: 60 }),
        ]);
        const blocked = !sessRl.allowed ? sessRl : !ipRl.allowed ? ipRl : null;
        if (blocked) {
          const res = NextResponse.json(
            { error: 'Too many requests. Please wait a moment and try again.' },
            { status: 429 },
          );
          res.headers.set('Retry-After', String(blocked.retryAfterSeconds));
          return applySecurityHeaders(res);
        }
      } else {
        const rl = await checkRateLimit({
          key: `api:${ip}`,
          limit: 30,
          windowSeconds: 60,
        });
        if (!rl.allowed) {
          const res = NextResponse.json(
            { error: 'Too many requests. Please wait a moment and try again.' },
            { status: 429 },
          );
          res.headers.set('Retry-After', String(rl.retryAfterSeconds));
          return applySecurityHeaders(res);
        }
      }
    }
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|icon.*|apple-touch-icon.*|opengraph-image.*|sw\\.js|manifest\\.webmanifest).*)',
  ],
};
