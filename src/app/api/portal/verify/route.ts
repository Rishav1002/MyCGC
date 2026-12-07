import { NextResponse } from 'next/server';
import {
  ErpError,
  fetchWithJar,
  isErpAuthRedirect,
  withErpSession,
} from '@/lib/erp/client';
import {
  attachSessionCookie,
  clearSessionCookie,
  NO_STORE_HEADERS,
  readSessionFromRequest,
} from '@/lib/erp/session';
import { classifyErpError, logErpEvent } from '@/lib/erp/telemetry';
import { parseDashboard } from '@/lib/erp/parsers';

/**
 * Fast cookie-only session check used on /login startup without re-hitting the upstream ERP.
 */
export async function GET(req: Request) {
  const session = await readSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { authenticated: false },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(
    { authenticated: true, studentId: session.studentId },
    { headers: NO_STORE_HEADERS },
  );
}

async function expiredVerifyResponse(req: Request): Promise<NextResponse> {
  const res = NextResponse.json(
    { error: 'Session expired. Sign in again' },
    { status: 401, headers: NO_STORE_HEADERS },
  );
  await clearSessionCookie(res, req);
  return res;
}

/**
 * Live ERP session verification with transparent auto-refresh if upstream IIS expired.
 */
export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    const session = await readSessionFromRequest(req);
    if (!session) {
      logErpEvent({
        route: '/api/portal/verify',
        status: 401,
        errorCode: 'AUTH_REDIRECT',
        durationMs: Date.now() - startedAt,
      });
      return expiredVerifyResponse(req);
    }

    const sessionRun = await withErpSession(session, async (activeJar) => {
      const res = await fetchWithJar(activeJar, 'https://student.cgc.ac.in/Dashboard.aspx', {
        headers: { Referer: 'https://student.cgc.ac.in/Dashboard.aspx' },
      });
      return {
        result: { dashRes: res, activeJar },
        authExpired: isErpAuthRedirect(res),
      };
    });
    const dashRes = sessionRun.data.dashRes;
    const jar = sessionRun.data.activeJar;

    const dash = parseDashboard(dashRes.text);
    if (dashRes.status === 200 && !dash.userName && dash.overallPortalPct === 0) {
      logErpEvent({
        route: '/api/portal/verify',
        status: 200,
        errorCode: 'PARSER_EMPTY',
        emptyModule: 'dashboard',
        durationMs: Date.now() - startedAt,
      });
    }
    const out = NextResponse.json(
      {
        verified: true,
        name: dash.userName || session.studentId,
        studentId: session.studentId,
        checkedAt: new Date().toISOString(),
      },
      { headers: NO_STORE_HEADERS },
    );

    if (sessionRun.refreshed || jar.isDirty()) {
      await attachSessionCookie(out, { ...session, cookies: jar.serialize() }, req);
    }
    logErpEvent({
      route: '/api/portal/verify',
      status: 200,
      durationMs: Date.now() - startedAt,
    });
    return out;
  } catch (err) {
    const status = err instanceof ErpError ? err.status : 500;
    logErpEvent({
      route: '/api/portal/verify',
      status,
      errorCode: classifyErpError(err),
      durationMs: Date.now() - startedAt,
    });
    if (err instanceof ErpError && err.status === 401) {
      return expiredVerifyResponse(req);
    }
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
