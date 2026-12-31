import type { NextResponse } from 'next/server';

export const THEME_BOOT_SCRIPT =
  "(function(){try{var raw=localStorage.getItem('my_cgc_settings_v1');var t=raw?JSON.parse(raw).theme:'auto';var dark=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var d=document.documentElement;d.classList.remove('dark','light');d.classList.add(dark?'dark':'light');var c=dark?'#0B0E16':'#EDF1F8';d.style.backgroundColor=c;document.querySelectorAll('meta[name=\"theme-color\"]').forEach(function(m){m.setAttribute('content',c);});}catch(e){}})();";

export function buildCsp(isDev = process.env.NODE_ENV !== 'production'): string {
  // Next.js 15 App Router emits inline self.__next_f hydration scripts on statically
  // prerendered routes (/ and /login), so script-src keeps 'unsafe-inline' unless
  // dynamic per-request nonces are used (which disables static optimization).
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://handlers.cgc.ac.in",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function getSecurityHeaders(
  isDev = process.env.NODE_ENV !== 'production',
): Record<string, string> {
  return {
    'Content-Security-Policy': buildCsp(isDev),
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-DNS-Prefetch-Control': 'off',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...(!isDev
      ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' }
      : {}),
  };
}

export function applySecurityHeaders(res: NextResponse): NextResponse {
  const headers = getSecurityHeaders();
  for (const [key, value] of Object.entries(headers)) {
    res.headers.set(key, value);
  }
  return res;
}
