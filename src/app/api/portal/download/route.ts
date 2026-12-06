import { NextResponse } from 'next/server';
import {
  assertSafeCgcUrl,
  CookieJar,
  ErpError,
  fetchWithJar,
  isErpAuthRedirect,
} from '@/lib/erp/client';
import {
  attachSessionCookie,
  clearSessionCookie,
  NO_STORE_HEADERS,
  readSessionFromRequest,
} from '@/lib/erp/session';
import { classifyErpError, logErpEvent } from '@/lib/erp/telemetry';

const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024; // 15 MB safety cap
const ALLOWED_DOWNLOAD_HOSTS = new Set(['student.cgc.ac.in', 'handlers.cgc.ac.in']);

/**
 * Authenticated download relay for allowlisted CGC portal attachments (PPT, PDF, DOC, circulars).
 */
export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    const session = await readSessionFromRequest(req);
    if (!session) {
      logErpEvent({
        route: '/api/portal/download',
        status: 401,
        errorCode: 'AUTH_REDIRECT',
        durationMs: Date.now() - startedAt,
      });
      const res = NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
      await clearSessionCookie(res, req);
      return res;
    }

    const body = (await req.json().catch(() => null)) as {
      url?: unknown;
    } | null;

    const targetUrl = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!targetUrl || targetUrl.length > 2048) {
      return NextResponse.json(
        { error: 'Valid target URL is required' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const parsed = assertSafeCgcUrl(targetUrl, undefined, ALLOWED_DOWNLOAD_HOSTS);
    const jar = CookieJar.fromSerialized(session.cookies);

    const fileRes = await fetchWithJar(
      jar,
      parsed.toString(),
      { headers: { Referer: 'https://student.cgc.ac.in/' } },
      8,
      MAX_DOWNLOAD_BYTES,
      ALLOWED_DOWNLOAD_HOSTS,
    );

    if (isErpAuthRedirect(fileRes)) {
      const res = NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
      await clearSessionCookie(res, req);
      return res;
    }

    if (fileRes.status >= 400) {
      return NextResponse.json(
        { error: 'Direct file download is not available for this portal item.' },
        { status: 422, headers: NO_STORE_HEADERS },
      );
    }

    const rawContentType = (fileRes.contentType || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (rawContentType.includes('text/html') || rawContentType.includes('xhtml')) {
      return NextResponse.json(
        { error: 'Direct file download is not available for this portal item.' },
        { status: 422, headers: NO_STORE_HEADERS },
      );
    }
    const safeContentType =
      rawContentType === 'image/svg+xml' ? 'application/octet-stream' : rawContentType;

    const buf = await fileRes.arrayBuffer();
    if (buf.byteLength > MAX_DOWNLOAD_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 15 MB relay download limit.' },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const rawName = parsed.pathname.split('/').pop() || 'document';
    const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'document';

    const out = new NextResponse(buf, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        'X-Content-Type-Options': 'nosniff',
        'Content-Type': safeContentType,
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
      },
    });
    if (jar.isDirty()) {
      await attachSessionCookie(out, { ...session, cookies: jar.serialize() }, req);
    }
    logErpEvent({
      route: '/api/portal/download',
      status: 200,
      durationMs: Date.now() - startedAt,
    });
    return out;
  } catch (err) {
    const status = err instanceof ErpError ? err.status : 500;
    logErpEvent({
      route: '/api/portal/download',
      status,
      errorCode: classifyErpError(err),
      durationMs: Date.now() - startedAt,
    });
    if (err instanceof ErpError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { error: 'Download failed' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
