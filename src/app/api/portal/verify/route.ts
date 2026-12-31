import { NextResponse } from 'next/server';
import {
  ErpError,
  fetchWithJar,
  isErpAuthRedirect,
  isErpUpstreamOutage,
  withErpSession,
} from '@/lib/erp/client';
import {
  attachSessionCookie,
  expiredSessionResponse,
  NO_STORE_HEADERS,
  readSessionFromRequest,
  SessionStoreUnavailableError,
  sessionStoreUnavailableResponse,
} from '@/lib/erp/session';
import { classifyErpError, logErpEvent } from '@/lib/erp/telemetry';
import { parseDashboard } from '@/lib/erp/parsers';

/**
 * Fast cookie-only session check used on /login startup without re-hitting the upstream ERP.
 */
export async function GET(req: Request) {
  try {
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
  } catch (err) {
    if (err instanceof SessionStoreUnavailableError) {
      return sessionStoreUnavailableResponse();
    }
    return NextResponse.json(
      { authenticated: false },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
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
      return expiredSessionResponse(req);
    }

    const sessionRun = await withErpSession(session, async (activeJar) => {
      const res = await fetchWithJar(activeJar, 'https://student.cgc.ac.in/Dashboard.aspx', {
        headers: { Referer: 'https://student.cgc.ac.in/Dashboard.aspx' },
      });
      if (isErpUpstreamOutage(res)) {
        throw new ErpError('CGC ERP is temporarily unavailable. Please try again shortly.', 503);
      }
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
    if (err instanceof SessionStoreUnavailableError) {
      logErpEvent({
        route: '/api/portal/verify',
        status: 503,
        errorCode: 'SESSION_STORE_UNAVAILABLE',
        durationMs: Date.now() - startedAt,
      });
      return sessionStoreUnavailableResponse();
    }
    const status = err instanceof ErpError ? err.status : 500;
    logErpEvent({
      route: '/api/portal/verify',
      status,
      errorCode: classifyErpError(err),
      durationMs: Date.now() - startedAt,
    });
    if (err instanceof ErpError && err.status === 401) {
      return expiredSessionResponse(req);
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
