import { NextResponse } from 'next/server';
import {
  ErpError,
  extractHiddenInputs,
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
import { isValidAttendancePageHtml, parseDateWiseAttendanceColVerified } from '@/lib/erp/parsers';
import { formatDateMomentLl } from '@/lib/attendance-math';
import type { LectureLogEntry } from '@/types/portal';

export const maxDuration = 60;

const ATTENDANCE_URL = 'https://student.cgc.ac.in/Attendance.aspx';

function buildAttendanceForm(
  inputs: Record<string, string>,
  llLabel: string,
): URLSearchParams {
  const form = new URLSearchParams();
  form.set('__EVENTTARGET', '');
  form.set('__EVENTARGUMENT', '');
  form.set('__LASTFOCUS', '');
  if (inputs['Scriptmanager1'] !== undefined) {
    form.set('Scriptmanager1', inputs['Scriptmanager1']);
  }
  form.set('__VIEWSTATE', inputs['__VIEWSTATE'] || '');
  form.set('__VIEWSTATEGENERATOR', inputs['__VIEWSTATEGENERATOR'] || '');
  form.set('__EVENTVALIDATION', inputs['__EVENTVALIDATION'] || '');
  form.set('ctl00$ContentPlaceHolder1$txtLectureDate', llLabel);
  form.set('ctl00$ContentPlaceHolder1$btnGetLectureDateWiseAttendance', 'Submit');
  return form;
}

async function expiredResponse(req: Request): Promise<NextResponse> {
  const res = NextResponse.json(
    { error: 'Session expired. Sign in again' },
    { status: 401, headers: NO_STORE_HEADERS },
  );
  await clearSessionCookie(res, req);
  return res;
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    const session = await readSessionFromRequest(req);
    if (!session) {
      logErpEvent({
        route: '/api/portal/attendance-batch',
        status: 401,
        errorCode: 'AUTH_REDIRECT',
        durationMs: Date.now() - startedAt,
      });
      return expiredResponse(req);
    }

    const body = (await req.json().catch(() => null)) as {
      dates?: unknown;
    } | null;

    const rawDates = Array.isArray(body?.dates) ? body.dates : [];
    const dates = Array.from(
      new Set(
        rawDates.filter(
          (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
        ),
      ),
    ).slice(0, 15);

    if (!dates.length) {
      return NextResponse.json({ logs: {}, failedDates: [] }, { headers: NO_STORE_HEADERS });
    }

    const sessionRun = await withErpSession(session, async (activeJar) => {
      const res = await fetchWithJar(activeJar, ATTENDANCE_URL, {
        headers: { Referer: 'https://student.cgc.ac.in/Dashboard.aspx' },
      });
      return {
        result: { attGet: res, activeJar },
        authExpired: isErpAuthRedirect(res),
      };
    });
    const jar = sessionRun.data.activeJar;
    const attGet = sessionRun.data.attGet;
    if (!isValidAttendancePageHtml(attGet.text)) {
      if (attGet.status === 200) {
        logErpEvent({
          route: '/api/portal/attendance-batch',
          status: 200,
          errorCode: 'PARSER_EMPTY',
          emptyModule: 'attendance',
          durationMs: Date.now() - startedAt,
        });
      }
      throw new ErpError('Could not initialize CGC attendance session. Please retry.', 502);
    }

    let currentInputs = extractHiddenInputs(attGet.text);
    if (!currentInputs['__VIEWSTATE']) {
      throw new ErpError('ERP ViewState missing on Attendance page. Please retry.', 502);
    }

    const logs: Record<string, LectureLogEntry[]> = {};
    const retrySequential: string[] = [];
    let sawAuthRedirect = false;

    // Bounded 4-worker parallel pool sharing one authenticated jar, with strict date verification
    let cursor = 0;
    const workerCount = Math.min(4, dates.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < dates.length) {
          const dateIso = dates[cursor++];
          const llLabel = formatDateMomentLl(dateIso);
          const form = buildAttendanceForm(currentInputs, llLabel);

          const res = await fetchWithJar(jar, ATTENDANCE_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: ATTENDANCE_URL,
            },
            body: form.toString(),
          }).catch(() => null);

          if (res && isErpAuthRedirect(res)) {
            sawAuthRedirect = true;
            retrySequential.push(dateIso);
            continue;
          }
          if (!res || !isValidAttendancePageHtml(res.text)) {
            retrySequential.push(dateIso);
            continue;
          }

          const parsed = parseDateWiseAttendanceColVerified(res.text, dateIso, llLabel);
          if (parsed.mismatch) {
            retrySequential.push(dateIso);
          } else {
            logs[dateIso] = parsed.entries;
          }
        }
      }),
    );

    if (sawAuthRedirect && Object.keys(logs).length === 0) {
      return expiredResponse(req);
    }

    // Chained ViewState sequential recovery for any concurrent collision/transient hiccup
    const failedDates: string[] = [];
    for (let idx = 0; idx < retrySequential.length; idx++) {
      const dateIso = retrySequential[idx];
      const llLabel = formatDateMomentLl(dateIso);
      const form = buildAttendanceForm(currentInputs, llLabel);

      const res = await fetchWithJar(jar, ATTENDANCE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: ATTENDANCE_URL,
        },
        body: form.toString(),
      }).catch(() => null);

      if (res && isErpAuthRedirect(res)) {
        if (Object.keys(logs).length === 0) {
          return expiredResponse(req);
        }
        failedDates.push(...retrySequential.slice(idx));
        break;
      }
      if (!res) {
        failedDates.push(...retrySequential.slice(idx));
        break;
      }

      const nextInputs = extractHiddenInputs(res.text);
      if (!isValidAttendancePageHtml(res.text)) {
        failedDates.push(dateIso);
        if (nextInputs['__VIEWSTATE']) {
          currentInputs = nextInputs;
          continue;
        }
        failedDates.push(...retrySequential.slice(idx + 1));
        break;
      }

      if (nextInputs['__VIEWSTATE']) {
        currentInputs = nextInputs;
      }
      const parsed = parseDateWiseAttendanceColVerified(res.text, dateIso, llLabel);
      if (parsed.mismatch) {
        failedDates.push(dateIso);
      } else {
        logs[dateIso] = parsed.entries;
      }
    }

    const out = NextResponse.json({ logs, failedDates }, { headers: NO_STORE_HEADERS });
    if (sessionRun.refreshed || jar.isDirty()) {
      await attachSessionCookie(
        out,
        { ...session, cookies: jar.serialize() },
        req,
      );
    }
    logErpEvent({
      route: '/api/portal/attendance-batch',
      status: 200,
      durationMs: Date.now() - startedAt,
    });
    return out;
  } catch (err) {
    const status = err instanceof ErpError ? err.status : 500;
    logErpEvent({
      route: '/api/portal/attendance-batch',
      status,
      errorCode: classifyErpError(err),
      durationMs: Date.now() - startedAt,
    });
    if (err instanceof ErpError && err.status === 401) {
      return expiredResponse(req);
    }
    if (err instanceof ErpError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { error: 'Batch attendance sync failed' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
