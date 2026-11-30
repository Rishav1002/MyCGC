import { NextResponse } from 'next/server';
import {
  ErpError,
  extractHiddenInputs,
  fetchWithJar,
  isErpAuthRedirect,
  loginToCgcPortal,
} from '@/lib/erp/client';
import { NO_STORE_HEADERS, resolvePortalCredentials } from '@/lib/erp/session';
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

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      username?: unknown;
      password?: unknown;
      dates?: unknown;
    } | null;

    const creds = resolvePortalCredentials(req, body);
    const rawDates = Array.isArray(body?.dates) ? body.dates : [];
    const dates = Array.from(
      new Set(
        rawDates.filter(
          (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
        ),
      ),
    ).slice(0, 15);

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
    const retrySequential: string[] = [];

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

          if (!res || isErpAuthRedirect(res) || !isValidAttendancePageHtml(res.text)) {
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

      if (!res || isErpAuthRedirect(res)) {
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
