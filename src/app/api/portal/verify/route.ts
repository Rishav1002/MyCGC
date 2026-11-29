import { NextResponse } from 'next/server';
import { ErpError, fetchWithJar, loginToCgcPortal } from '@/lib/erp/client';
import { NO_STORE_HEADERS, resolvePortalCredentials } from '@/lib/erp/session';
import { parseDashboard } from '@/lib/erp/parsers';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      username?: unknown;
      password?: unknown;
    } | null;
    const creds = resolvePortalCredentials(req, body);
    if (!creds) {
      return NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    const { jar, landingUrl } = await loginToCgcPortal(creds.username, creds.password);
    const dashRes = await fetchWithJar(
      jar,
      landingUrl.includes('Dashboard') ? landingUrl : 'https://student.cgc.ac.in/Dashboard.aspx',
    );
    const dash = parseDashboard(dashRes.text);

    return NextResponse.json(
      {
        verified: true,
        name: dash.userName || creds.username,
        studentId: creds.username,
        checkedAt: new Date().toISOString(),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    if (err instanceof ErpError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { error: 'Verification failed' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
