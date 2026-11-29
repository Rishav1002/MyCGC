import { NextResponse } from 'next/server';
import {
  assertSafeCgcUrl,
  ErpError,
  fetchWithJar,
  loginToCgcPortal,
} from '@/lib/erp/client';
import { NO_STORE_HEADERS, resolvePortalCredentials } from '@/lib/erp/session';

/**
 * Authenticated download relay for student.cgc.ac.in attachments (PPT, PDF, DOC, circulars).
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      username?: unknown;
      password?: unknown;
      url?: unknown;
    } | null;

    const creds = resolvePortalCredentials(req, body);
    const targetUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!creds) {
      return NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }
    if (!targetUrl || targetUrl.length > 2048) {
      return NextResponse.json(
        { error: 'Valid target URL is required' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const parsed = assertSafeCgcUrl(targetUrl);

    const { jar } = await loginToCgcPortal(creds.username, creds.password);
    const fileRes = await fetchWithJar(jar, parsed.toString(), {
      headers: { Referer: 'https://student.cgc.ac.in/' },
    });

    const contentType = fileRes.contentType || 'application/octet-stream';
    if (contentType.toLowerCase().includes('text/html')) {
      return NextResponse.json(
        { error: 'Direct file download is not available for this portal item.' },
        { status: 422, headers: NO_STORE_HEADERS },
      );
    }

    const buf = await fileRes.arrayBuffer();
    const rawName = parsed.pathname.split('/').pop() || 'document';
    const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'document';

    return new NextResponse(buf, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
      },
    });
  } catch (err) {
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
