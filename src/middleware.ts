import { NextResponse, type NextRequest } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { applySecurityHeaders } from '@/lib/security-headers';

const SESSION_COOKIE_NAME = 'my_cgc_session';

function getExpectedOriginInfo(req: NextRequest): {
  hosts: Set<string>;
  origins: Set<string>;
} {
  const hosts = new Set<string>();
  const origins = new Set<string>();
  const isProd = process.env.NODE_ENV === 'production';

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

  const allowedOriginEnv = process.env.ALLOWED_ORIGIN?.trim();
  if (allowedOriginEnv) {
    try {
      const envUrl = new URL(allowedOriginEnv);
      hosts.add(envUrl.host.toLowerCase());
      origins.add(envUrl.origin.toLowerCase());
    } catch {
      // Ignore malformed env override
    }
  }

  return { hosts, origins };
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
      const hasSessionCookie = Boolean(req.cookies.get(SESSION_COOKIE_NAME)?.value);
      const isAuthCheck = pathname === '/api/portal/sync' || pathname === '/api/portal/verify';

      const rl = await checkRateLimit(
        !hasSessionCookie && isAuthCheck && req.method === 'POST'
          ? { key: `login:${ip}`, limit: 10, windowSeconds: 900 }
          : { key: `api:${ip}`, limit: 30, windowSeconds: 60 },
      );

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

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|icon.*|apple-touch-icon.*|opengraph-image.*|sw\\.js|manifest\\.webmanifest).*)',
  ],
};
