import { NextResponse, type NextRequest } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';

const SESSION_COOKIE_NAME = 'my_cgc_session';

function buildCsp(): string {
  const isDev = process.env.NODE_ENV !== 'production';
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "img-src 'self' data: blob: https://handlers.cgc.ac.in",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('Content-Security-Policy', buildCsp());
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.headers.set('X-DNS-Prefetch-Control', 'off');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return res;
}

function getExpectedHosts(req: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
  const hostHeader = req.headers.get('host')?.trim().toLowerCase();
  if (forwardedHost) hosts.add(forwardedHost);
  if (hostHeader) hosts.add(hostHeader);
  try {
    hosts.add(new URL(req.url).host.toLowerCase());
  } catch {
    // Ignore invalid request URL
  }
  const allowedOriginEnv = process.env.ALLOWED_ORIGIN?.trim();
  if (allowedOriginEnv) {
    try {
      hosts.add(new URL(allowedOriginEnv).host.toLowerCase());
    } catch {
      // Ignore malformed env override
    }
  }
  return hosts;
}

function isSameOriginRequest(req: NextRequest): boolean {
  const expectedHosts = getExpectedHosts(req);
  if (expectedHosts.size === 0) return false;

  const origin = req.headers.get('origin')?.trim();
  if (origin) {
    try {
      return expectedHosts.has(new URL(origin).host.toLowerCase());
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer')?.trim();
  if (referer) {
    try {
      return expectedHosts.has(new URL(referer).host.toLowerCase());
    } catch {
      return false;
    }
  }

  return false;
}

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'local';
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
    '/((?!_next/static|_next/image|favicon\\.ico|icon.*|apple-touch-icon.*|sw\\.js|manifest\\.webmanifest).*)',
  ],
};
