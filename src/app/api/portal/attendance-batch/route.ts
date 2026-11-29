import { NextResponse } from 'next/server';
import {
  ErpError,
  extractHiddenInputs,
  fetchWithJar,
  isErpAuthRedirect,
  loginToCgcPortal,
} from '@/lib/erp/client';
import { NO_STORE_HEADERS, resolvePortalCredentials } from '@/lib/erp/session';
import { isValidAttendancePageHtml, parseDateWiseAttendanceCol } from '@/lib/erp/parsers';
import { formatDateMomentLl } from '@/lib/attendance-math';
import type { LectureLogEntry } from '@/types/portal';

export const maxDuration = 60;

const ATTENDANCE_URL = 'https://student.cgc.ac.in/Attendance.aspx';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      username?: unknown;
      password?: unknown;
      dates?: unknown;
    } | null;

    const creds = resolvePortalCredentials(req, body);
    const rawDates = Array.isArray(body?.dates) ? body.dates : [];
    const dates = rawDates
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      .slice(0, 10);

    if (!creds) {
      return NextResponse.json(
        { error: 'Session expired. Please sign in again.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }
    if (!dates.length) {
      return NextResponse.json({ logs: {}, failedDates: [] }, { headers: NO_STORE_HEADERS });
    }

    const { jar } = await loginToCgcPortal(creds.username, creds.password);
    const attGet = await fetchWithJar(jar, ATTENDANCE_URL, {
      headers: { Referer: 'https://student.cgc.ac.in/Dashboard.aspx' },
    });
    if (isErpAuthRedirect(attGet) || !isValidAttendancePageHtml(attGet.text)) {
      throw new ErpError('Could not initialize CGC attendance session. Please retry.', 502);
    }

    let currentInputs = extractHiddenInputs(attGet.text);
    if (!currentInputs['__VIEWSTATE']) {
      throw new ErpError('ERP ViewState missing on Attendance page. Please retry.', 502);
    }

    const logs: Record<string, LectureLogEntry[]> = {};
    const failedDates: string[] = [];

    // Chain ASP.NET ViewState sequentially so Session state never collides or returns stale days
    for (let idx = 0; idx < dates.length; idx++) {
      const dateIso = dates[idx];
      const llLabel = formatDateMomentLl(dateIso);
      const form = new URLSearchParams();
      form.set('__EVENTTARGET', '');
      form.set('__EVENTARGUMENT', '');
      form.set('__LASTFOCUS', '');
      if (currentInputs['Scriptmanager1'] !== undefined) {
        form.set('Scriptmanager1', currentInputs['Scriptmanager1']);
      }
      form.set('__VIEWSTATE', currentInputs['__VIEWSTATE'] || '');
      form.set('__VIEWSTATEGENERATOR', currentInputs['__VIEWSTATEGENERATOR'] || '');
      form.set('__EVENTVALIDATION', currentInputs['__EVENTVALIDATION'] || '');
      form.set('ctl00$ContentPlaceHolder1$txtLectureDate', llLabel);
      form.set('ctl00$ContentPlaceHolder1$btnGetLectureDateWiseAttendance', 'Submit');

      const res = await fetchWithJar(jar, ATTENDANCE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: ATTENDANCE_URL,
        },
        body: form.toString(),
      }).catch(() => null);

      if (!res || isErpAuthRedirect(res)) {
        failedDates.push(...dates.slice(idx));
        break;
      }

      const nextInputs = extractHiddenInputs(res.text);
      if (!isValidAttendancePageHtml(res.text)) {
        failedDates.push(dateIso);
        if (nextInputs['__VIEWSTATE']) {
          currentInputs = nextInputs;
          continue;
        }
        failedDates.push(...dates.slice(idx + 1));
        break;
      }

      if (nextInputs['__VIEWSTATE']) {
        currentInputs = nextInputs;
      }
      logs[dateIso] = parseDateWiseAttendanceCol(res.text, dateIso, llLabel);
    }

    return NextResponse.json({ logs, failedDates }, { headers: NO_STORE_HEADERS });
  } catch (err) {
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
