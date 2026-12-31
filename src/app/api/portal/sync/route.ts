import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  assertSafeCgcUrl,
  CookieJar,
  ErpError,
  extractHiddenInputs,
  fetchWithJar,
  isErpAuthRedirect,
  isErpUpstreamOutage,
  loginToCgcPortal,
  sanitizeInlineAvatarDataUrl,
  withErpSession,
} from '@/lib/erp/client';
import {
  attachSessionCookie,
  expiredSessionResponse,
  NO_STORE_HEADERS,
  parseOpaqueSessionIdFromRequest,
  readJsonBodyCapped,
  readSessionFromRequest,
  resolveExplicitLoginCredentials,
  revokeRedisSessionId,
  SessionStoreUnavailableError,
  sessionStoreUnavailableResponse,
  type PortalSessionData,
} from '@/lib/erp/session';
import { classifyErpError, logErpEvent } from '@/lib/erp/telemetry';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  extractFacultyMapFromHtml,
  extractFinalResultPostbackTargets,
  extractResultSemesterTabs,
  isValidAttendancePageHtml,
  parseAcademicHome,
  parseAttendancePage,
  parseChartData,
  parseDailyTimeTable,
  parseDailyTimeTableVerified,
  parseDashboard,
  parseEcontentPage,
  parseExamDatesheet,
  parseFeesPaid,
  parseFeesPending,
  parseFinalResultPage,
  parseHolidays,
  parseNotices,
  parseProfile,
  parseResults,
  parseSpiCpi,
  parseSpiCpiHistory,
  parseSubjectDetailsPage,
  parseWeeklyTimeTable,
} from '@/lib/erp/parsers';
import {
  mergeExamResultGroups,
  mergeFinalResults,
} from '@/lib/semester-archive';
import {
  formatDateMomentLl,
  formatFacultyDisplayName,
  getIstNowParts,
  getSemesterNumber,
  getWeekWeekdayIsos,
  isBetterFacultyName,
  isFullFacultyName,
  normalizeLectureKind,
  normalizeSemesterLabel,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import type {
  AssignmentItem,
  EContentItem,
  LabManualItem,
  LectureLogEntry,
  PortalSnapshot,
  RoutineSlot,
  SyllabusItem,
  SyncModuleStatus,
  TeachingSchemeItem,
} from '@/types/portal';

export const maxDuration = 60;

const BASE = 'https://student.cgc.ac.in';
const TOTAL_REQUEST_BUDGET_MS = 50_000;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, runWorker),
  );
  return results;
}

function okHtmlRes<T extends { status: number; url: string; text: string }>(res: T | null): T | null {
  return res && !isErpAuthRedirect(res) ? res : null;
}

function okJsonRes<T extends { status: number; url: string; text: string }>(res: T | null): T | null {
  if (!res || isErpAuthRedirect(res)) return null;
  return !res.text.trim().startsWith('<') ? res : null;
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const requestDeadlineMs = startedAt + TOTAL_REQUEST_BUDGET_MS;
  let syncModeForLog: 'quick' | 'full' | undefined;
  try {
    const bodyRead = await readJsonBodyCapped(req, 16 * 1024);
    if (bodyRead.tooLarge) {
      return NextResponse.json(
        { error: 'Request payload too large.' },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }
    const body = (bodyRead.data && typeof bodyRead.data === 'object'
      ? bodyRead.data
      : null) as {
      username?: unknown;
      password?: unknown;
      remember?: unknown;
      mode?: unknown;
    } | null;

    const explicitCreds = resolveExplicitLoginCredentials(body);
    let existingSession: PortalSessionData | null = null;
    let jar: CookieJar;
    let landingUrl = `${BASE}/Dashboard.aspx`;
    let studentId: string;
    let sessionPassword: string;
    let rememberSession: boolean;
    let sessionRefreshed = false;
    let dashRes: Awaited<ReturnType<typeof fetchWithJar>>;

    const explicitLogin = Boolean(explicitCreds);
    const syncMode: 'quick' | 'full' = !explicitLogin && body?.mode === 'quick' ? 'quick' : 'full';
    syncModeForLog = syncMode;

    if (explicitCreds) {
      const ip = getClientIp(req);
      const userHash = createHash('sha256')
        .update(explicitCreds.username.toLowerCase())
        .digest('hex')
        .slice(0, 16);
      const [ipLoginRl, credLoginRl] = await Promise.all([
        checkRateLimit({
          key: `login-ip:${ip}`,
          limit: 15,
          windowSeconds: 900,
        }),
        checkRateLimit({
          key: `login-cred:${ip}:${userHash}`,
          limit: 10,
          windowSeconds: 900,
        }),
      ]);
      const blocked = !ipLoginRl.allowed ? ipLoginRl : !credLoginRl.allowed ? credLoginRl : null;
      if (blocked) {
        logErpEvent({
          route: '/api/portal/sync',
          syncMode: 'full',
          status: 429,
          errorCode: 'RATE_LIMITED',
          durationMs: Date.now() - startedAt,
        });
        return NextResponse.json(
          { error: 'Too many sign-in attempts. Please wait 15 minutes and try again.' },
          {
            status: 429,
            headers: {
              ...NO_STORE_HEADERS,
              'Retry-After': String(blocked.retryAfterSeconds),
            },
          },
        );
      }

      const oldSid = parseOpaqueSessionIdFromRequest(req);
      const loginResult = await loginToCgcPortal(explicitCreds.username, explicitCreds.password);
      if (oldSid) {
        await revokeRedisSessionId(oldSid).catch(() => null);
      }
      jar = loginResult.jar;
      landingUrl = loginResult.landingUrl;
      studentId = explicitCreds.username;
      sessionPassword = explicitCreds.password;
      rememberSession = body?.remember !== false;
      dashRes = await fetchWithJar(
        jar,
        landingUrl.includes('Dashboard') ? landingUrl : `${BASE}/Dashboard.aspx`,
        { headers: { Referer: 'https://login.cgc.ac.in/' } },
      );
      if (isErpUpstreamOutage(dashRes)) {
        throw new ErpError('CGC ERP is temporarily unavailable. Please try again shortly.', 503);
      }
      if (isErpAuthRedirect(dashRes)) {
        throw new ErpError('CGC ERP dashboard did not load cleanly. Please retry.', 502);
      }
    } else {
      existingSession = await readSessionFromRequest(req);
      if (!existingSession) {
        logErpEvent({
          route: '/api/portal/sync',
          status: 401,
          errorCode: 'AUTH_REDIRECT',
          durationMs: Date.now() - startedAt,
        });
        return expiredSessionResponse(req);
      }
      studentId = existingSession.studentId;
      sessionPassword = existingSession.password;
      rememberSession = existingSession.remember;

      const sessionRun = await withErpSession(existingSession, async (activeJar) => {
        const res = await fetchWithJar(activeJar, `${BASE}/Dashboard.aspx`, {
          headers: { Referer: `${BASE}/Dashboard.aspx` },
        });
        if (isErpUpstreamOutage(res)) {
          throw new ErpError('CGC ERP is temporarily unavailable. Please try again shortly.', 503);
        }
        return {
          result: { dashRes: res, activeJar },
          authExpired: isErpAuthRedirect(res),
        };
      });
      jar = sessionRun.data.activeJar;
      dashRes = sessionRun.data.dashRes;
      sessionRefreshed = sessionRun.refreshed;
    }

    const dash = parseDashboard(dashRes.text);
    if (
      dashRes.status === 200 &&
      !dash.userName &&
      dash.overallPortalPct === 0 &&
      dash.events.length === 0
    ) {
      logErpEvent({
        route: '/api/portal/sync',
        syncMode,
        status: 200,
        errorCode: 'PARSER_EMPTY',
        emptyModule: 'dashboard',
        durationMs: Date.now() - startedAt,
      });
    }
    const istNow = getIstNowParts();
    const todayIso = istNow.isoDate;

    // Fetch core fast modules with bounded concurrency (4) to prevent IIS ASP.NET SessionState lock contention.
    // Quick sync only fetches Attendance, ChartData, and today's TimeTable (3 lightweight calls).
    type FetchResult = Awaited<ReturnType<typeof fetchWithJar>> | null;
    type ModuleTask = { key: string; run: () => Promise<FetchResult> };

    const moduleTasks: ModuleTask[] = [
      {
        key: 'att',
        run: () => fetchWithJar(jar, `${BASE}/Attendance.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }),
      },
      {
        key: 'chart',
        run: () =>
          fetchWithJar(jar, `${BASE}/Attendance.aspx/ChartData`, {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'X-Requested-With': 'XMLHttpRequest',
              Referer: `${BASE}/Attendance.aspx`,
            },
          }).catch(() => null),
      },
      {
        key: 'dailyTt',
        run: () =>
          fetchWithJar(jar, `${BASE}/TimeTable.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
      },
    ];

    if (syncMode === 'full') {
      moduleTasks.push(
        {
          key: 'spi',
          run: () =>
            fetchWithJar(jar, `${BASE}/Dashboard.aspx/GetStudentSPICPI`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'X-Requested-With': 'XMLHttpRequest',
                Referer: `${BASE}/Dashboard.aspx`,
              },
              body: '{}',
            }).catch(() => null),
        },
        {
          key: 'notices',
          run: () => fetchWithJar(jar, `${BASE}/Notices.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'weekTt',
          run: () => fetchWithJar(jar, `${BASE}/StudentMasterTimeTable.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'profile',
          run: () => fetchWithJar(jar, `${BASE}/StudentMasterInfo.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'feesPending',
          run: () => fetchWithJar(jar, `${BASE}/PrintFeesReceipt.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'results',
          run: () => fetchWithJar(jar, `${BASE}/StudentResult.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'exam',
          run: () => fetchWithJar(jar, `${BASE}/ExamHallTicket.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'finalResult',
          run: () => fetchWithJar(jar, `${BASE}/FinalResult.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'holidays',
          run: () => fetchWithJar(jar, `${BASE}/Holidays.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'academic',
          run: () => fetchWithJar(jar, `${BASE}/AcademicDash/StudentUI/StudentHome.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
        {
          key: 'econtent',
          run: () => fetchWithJar(jar, `${BASE}/Econtent.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
        },
      );
    }

    const settledModules = await mapWithConcurrency(moduleTasks, 4, async (task) => ({
      key: task.key,
      res: await task.run(),
    }));
    const modMap = new Map<string, FetchResult>(settledModules.map((m) => [m.key, m.res]));

    const attRes = modMap.get('att') ?? null;
    if (!attRes || isErpUpstreamOutage(attRes)) {
      throw new ErpError('CGC ERP is temporarily unavailable. Please try again shortly.', 503);
    }
    if (isErpAuthRedirect(attRes)) {
      if (!explicitLogin) {
        logErpEvent({
          route: '/api/portal/sync',
          syncMode,
          status: 401,
          errorCode: 'AUTH_REDIRECT',
          durationMs: Date.now() - startedAt,
        });
        return expiredSessionResponse(req);
      }
      throw new ErpError('CGC ERP attendance page could not be verified. Please retry.', 502);
    }
    if (!isValidAttendancePageHtml(attRes.text)) {
      if (attRes.status === 200) {
        logErpEvent({
          route: '/api/portal/sync',
          syncMode,
          status: 200,
          errorCode: 'PARSER_EMPTY',
          emptyModule: 'attendance',
          durationMs: Date.now() - startedAt,
        });
      }
      throw new ErpError('CGC ERP attendance page could not be verified. Please retry.', 502);
    }
    const spiRes = modMap.get('spi') ?? null;
    const chartRes = modMap.get('chart') ?? null;
    const dailyTtRes = modMap.get('dailyTt') ?? null;
    const noticesRes = modMap.get('notices') ?? null;
    const weekTtRes = modMap.get('weekTt') ?? null;
    const profileRes = modMap.get('profile') ?? null;
    const feesPendingRes = modMap.get('feesPending') ?? null;
    const resultsRes = modMap.get('results') ?? null;
    const examRes = modMap.get('exam') ?? null;
    const finalResultRes = modMap.get('finalResult') ?? null;
    const holidaysRes = modMap.get('holidays') ?? null;
    const academicRes = modMap.get('academic') ?? null;
    const econtentRes = modMap.get('econtent') ?? null;



    const validSpiRes = okJsonRes(spiRes);
    const validChartRes = okJsonRes(chartRes);
    const validWeekTtRes = okHtmlRes(weekTtRes);
    const validDailyTtRes = okHtmlRes(dailyTtRes);
    const validProfileRes = okHtmlRes(profileRes);
    const validFeesPendingRes = okHtmlRes(feesPendingRes);
    const validResultsRes = okHtmlRes(resultsRes);
    const validExamRes = okHtmlRes(examRes);
    const validFinalResultRes = okHtmlRes(finalResultRes);
    const validNoticesRes = okHtmlRes(noticesRes);
    const validHolidaysRes = okHtmlRes(holidaysRes);
    const validAcademicRes = okHtmlRes(academicRes);
    const validEcontentRes = okHtmlRes(econtentRes);

    // Paid Fees requires postback from PrintFeesReceipt.aspx __VIEWSTATE
    const feeInputs = validFeesPendingRes ? extractHiddenInputs(validFeesPendingRes.text) : {};
    const feeForm = new URLSearchParams();
    feeForm.set('__EVENTTARGET', 'ctl00$ContentPlaceHolder1$rbFees$1');
    feeForm.set('__EVENTARGUMENT', '');
    feeForm.set('__LASTFOCUS', '');
    feeForm.set('__VIEWSTATE', feeInputs['__VIEWSTATE'] || '');
    feeForm.set('__VIEWSTATEGENERATOR', feeInputs['__VIEWSTATEGENERATOR'] || '');
    feeForm.set('__EVENTVALIDATION', feeInputs['__EVENTVALIDATION'] || '');
    feeForm.set('ctl00$ContentPlaceHolder1$rbFees', 'R');

    const feesPaidPromise = validFeesPendingRes
      ? fetchWithJar(jar, `${BASE}/PrintFeesReceipt.aspx`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: `${BASE}/PrintFeesReceipt.aspx` },
          body: feeForm.toString(),
        }).catch(() => null)
      : Promise.resolve(null);

    // Fetch student photo only on explicit login / full sync if not embedded inline
    let photoDataUrl = sanitizeInlineAvatarDataUrl(dash.profileBase64Img);
    let safeAvatarUrl: string | null = null;
    if (syncMode === 'full' && !photoDataUrl && dash.headerAvatarSrc) {
      try {
        safeAvatarUrl = assertSafeCgcUrl(dash.headerAvatarSrc, `${BASE}/`).toString();
      } catch {
        safeAvatarUrl = null;
      }
    }
    const photoPromise = safeAvatarUrl
      ? fetchWithJar(
          jar,
          safeAvatarUrl,
          { headers: { Referer: `${BASE}/Dashboard.aspx` } },
          8,
          2 * 1024 * 1024,
        )
          .then(async (imgRes) => {
            const mime = imgRes.contentType.split(';')[0].trim().toLowerCase();
            if (imgRes.status !== 200 || !mime.startsWith('image/') || mime.includes('svg')) {
              return null;
            }
            const buf = await imgRes.arrayBuffer();
            if (buf.byteLength === 0 || buf.byteLength > 2 * 1024 * 1024) {
              return null;
            }
            return `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;
          })
          .catch(() => null)
      : Promise.resolve(photoDataUrl);

    const [feesPaidRawRes, resolvedPhoto] = await Promise.all([feesPaidPromise, photoPromise]);
    const validFeesPaidRes = okHtmlRes(feesPaidRawRes);
    photoDataUrl = resolvedPhoto;

    const attParsed = parseAttendancePage(attRes.text, todayIso);
    const chartData = validChartRes ? parseChartData(validChartRes.text) : { subjects: [], lab: [], theory: [], workshop: [] };
    const weeklyRoutine = validWeekTtRes ? parseWeeklyTimeTable(validWeekTtRes.text) : [];
    const dailyRoutine = validDailyTtRes
      ? parseDailyTimeTable(validDailyTtRes.text, istNow.dayIndex, istNow.dayName).map((s) => ({
          ...s,
          dateLabel: formatDateMomentLl(todayIso),
        }))
      : [];

    if (
      syncMode === 'full' &&
      validWeekTtRes?.status === 200 &&
      weeklyRoutine.length === 0
    ) {
      logErpEvent({
        route: '/api/portal/sync',
        syncMode,
        status: 200,
        errorCode: 'PARSER_EMPTY',
        emptyModule: 'timetable',
        durationMs: Date.now() - startedAt,
      });
    }

    const extraHtmlFaculty: Record<string, string> = {};
    const absorbHtmlFaculty = (html: string | undefined) => {
      if (!html) return;
      const found = extractFacultyMapFromHtml(html);
      for (const [k, v] of Object.entries(found)) {
        if (!extraHtmlFaculty[k] || v.length > extraHtmlFaculty[k].length) {
          extraHtmlFaculty[k] = v;
        }
      }
    };
    absorbHtmlFaculty(validWeekTtRes?.text);
    absorbHtmlFaculty(validDailyTtRes?.text);
    absorbHtmlFaculty(attRes.text);
    absorbHtmlFaculty(validAcademicRes?.text);

    // Fetch ALL remaining Mon..Sun weekdays of the current week from TimeTable.aspx during Full Sync
    // using bounded concurrency (4 workers) + sequential chained-ViewState fallback for any mismatch.
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const allWeekDailySlots: RoutineSlot[] = [...dailyRoutine];
    if (syncMode === 'full' && validDailyTtRes) {
      let ttInputs = extractHiddenInputs(validDailyTtRes.text);
      const otherDays = getWeekWeekdayIsos(todayIso).filter(
        (w) => w.dayIndex !== istNow.dayIndex,
      );

      const buildTtForm = (inputs: Record<string, string>, isoDate: string) => {
        const ttForm = new URLSearchParams();
        ttForm.set('__EVENTTARGET', '');
        ttForm.set('__EVENTARGUMENT', '');
        ttForm.set('__LASTFOCUS', '');
        if (inputs['Scriptmanager1'] !== undefined) {
          ttForm.set('Scriptmanager1', inputs['Scriptmanager1']);
        }
        ttForm.set('__VIEWSTATE', inputs['__VIEWSTATE'] || '');
        ttForm.set('__VIEWSTATEGENERATOR', inputs['__VIEWSTATEGENERATOR'] || '');
        ttForm.set('__EVENTVALIDATION', inputs['__EVENTVALIDATION'] || '');
        ttForm.set('ctl00$ContentPlaceHolder1$txtTimeTableDate', formatDateMomentLl(isoDate));
        ttForm.set('ctl00$ContentPlaceHolder1$btnView', 'View');
        return ttForm;
      };

      if (ttInputs['__VIEWSTATE'] && otherDays.length > 0) {
        const retryWeekdays: typeof otherDays = [];

        await mapWithConcurrency(otherDays, 4, async (w) => {
          const dayRes = await fetchWithJar(jar, `${BASE}/TimeTable.aspx`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: `${BASE}/TimeTable.aspx`,
            },
            body: buildTtForm(ttInputs, w.isoDate).toString(),
          }).catch(() => null);

          if (!dayRes || isErpAuthRedirect(dayRes)) {
            retryWeekdays.push(w);
            return;
          }

          const parsed = parseDailyTimeTableVerified(
            dayRes.text,
            w.dayIndex,
            dayNames[w.dayIndex] ?? 'Monday',
            w.isoDate,
          );
          if (parsed.mismatch) {
            retryWeekdays.push(w);
            return;
          }
          absorbHtmlFaculty(dayRes.text);
          const lbl = formatDateMomentLl(w.isoDate);
          allWeekDailySlots.push(...parsed.slots.map((s) => ({ ...s, dateLabel: lbl })));
        });

        for (const w of retryWeekdays) {
          const dayRes = await fetchWithJar(jar, `${BASE}/TimeTable.aspx`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: `${BASE}/TimeTable.aspx`,
            },
            body: buildTtForm(ttInputs, w.isoDate).toString(),
          }).catch(() => null);

          if (!dayRes || isErpAuthRedirect(dayRes)) break;
          const nextInputs = extractHiddenInputs(dayRes.text);
          if (nextInputs['__VIEWSTATE']) {
            ttInputs = nextInputs;
          }
          const parsed = parseDailyTimeTableVerified(
            dayRes.text,
            w.dayIndex,
            dayNames[w.dayIndex] ?? 'Monday',
            w.isoDate,
          );
          if (parsed.mismatch) continue;
          absorbHtmlFaculty(dayRes.text);
          const lbl = formatDateMomentLl(w.isoDate);
          allWeekDailySlots.push(...parsed.slots.map((s) => ({ ...s, dateLabel: lbl })));
        }
      }
    }

    const profileParsed = validProfileRes
      ? parseProfile(validProfileRes.text)
      : {
          profile: { academic: {}, personal: {}, contact: {} },
          studentId,
          rollNo: '',
          enrollmentNo: '',
          fullName: dash.userName || studentId,
          program: '',
          semester: '',
          academicYear: '',
        };
    const pendingFees = validFeesPendingRes ? parseFeesPending(validFeesPendingRes.text) : [];
    const paidFees = validFeesPaidRes ? parseFeesPaid(validFeesPaidRes.text) : [];
    let results = validResultsRes ? parseResults(validResultsRes.text) : [];
    const discoveredResultSemesters = new Map<string, string>();
    const addResultSemester = (raw?: string) => {
      const norm = normalizeSemesterLabel(raw);
      if (!norm) return;
      const key = norm.toLowerCase();
      if (!discoveredResultSemesters.has(key)) {
        discoveredResultSemesters.set(key, norm);
      }
    };
    for (const r of results) addResultSemester(r.semester);

    // Pull inactive semester tabs (e.g. Sem 1 MST marks after advancing to Sem 2)
    if (validResultsRes) {
      const allResTabs = extractResultSemesterTabs(validResultsRes.text);
      for (const t of allResTabs) addResultSemester(t.semester);
      if (syncMode === 'full') {
        // Always re-crawl inactive semester tabs on Full Sync (newest semester first)
        // so newly published End-Sem or corrected marks on prior semesters are never missed.
        const semTabs = allResTabs
          .filter((t) => !t.isActive)
          .sort((a, b) => getSemesterNumber(b.semester) - getSemesterNumber(a.semester))
          .slice(0, 12);
        let resInputs = extractHiddenInputs(validResultsRes.text);
        if (semTabs.length > 0 && resInputs['__VIEWSTATE']) {
          const resultDeadlineMs = Math.min(startedAt + 24_000, requestDeadlineMs - 14_000);
          for (const tab of semTabs) {
            if (Date.now() > resultDeadlineMs) break;
            const form = new URLSearchParams();
            form.set('__EVENTTARGET', tab.eventTarget);
            form.set('__EVENTARGUMENT', tab.eventArg);
            form.set('__LASTFOCUS', '');
            form.set('__VIEWSTATE', resInputs['__VIEWSTATE'] || '');
            form.set('__VIEWSTATEGENERATOR', resInputs['__VIEWSTATEGENERATOR'] || '');
            form.set('__EVENTVALIDATION', resInputs['__EVENTVALIDATION'] || '');
            if (resInputs['Scriptmanager1'] !== undefined) {
              form.set('Scriptmanager1', resInputs['Scriptmanager1']);
            }
            const tabRes = await fetchWithJar(jar, `${BASE}/StudentResult.aspx`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: `${BASE}/StudentResult.aspx`,
              },
              body: form.toString(),
            }).catch(() => null);
            if (!tabRes || isErpAuthRedirect(tabRes)) break;
            const nextInputs = extractHiddenInputs(tabRes.text);
            if (nextInputs['__VIEWSTATE']) resInputs = nextInputs;
            const tabGroups = parseResults(tabRes.text).map((g) => ({
              ...g,
              semester: g.semester || tab.semester,
            }));
            for (const g of tabGroups) addResultSemester(g.semester);
            results = mergeExamResultGroups(results, tabGroups);
          }
        }
      }
    }
    const examsRaw = validExamRes ? parseExamDatesheet(validExamRes.text) : [];
    const parsedAcademicHome = validAcademicRes
      ? parseAcademicHome(validAcademicRes.text)
      : {
          totalAssignments: 0,
          submittedAssignments: 0,
          subjects: [],
          recentContent: [],
          assignments: [],
          syllabi: [],
          sidebarFaculties: {} as Record<string, string>,
        };
    const { sidebarFaculties, ...academic } = parsedAcademicHome;
    const econtentNotes = validEcontentRes ? parseEcontentPage(validEcontentRes.text) : [];

    // Bounded-concurrency (4 workers) subject detail fetches with leak-free per-request AbortController
    const detailTargets =
      syncMode === 'full'
        ? academic.subjects.filter((s) => s.detailUrl && s.detailUrl !== '#').slice(0, 24)
        : [];
    const subjectDetailsDeadlineMs = requestDeadlineMs - 10_000;

    const subjectDetailResults = detailTargets.length
      ? await mapWithConcurrency(detailTargets, 4, async (sub) => {
          if (Date.now() > subjectDetailsDeadlineMs) return null;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          try {
            const r = await fetchWithJar(
              jar,
              sub.detailUrl,
              {
                headers: { Referer: `${BASE}/AcademicDash/StudentUI/StudentHome.aspx` },
              },
              8,
              undefined,
              undefined,
              controller.signal,
            );
            return isErpAuthRedirect(r) ? null : parseSubjectDetailsPage(r.text, sub.shortCode);
          } catch {
            return null;
          } finally {
            clearTimeout(timer);
          }
        })
      : [];
    const settledDetailsCount = subjectDetailResults.filter(Boolean).length;

    const allNotes: EContentItem[] = [...dash.recentContent, ...econtentNotes];
    const allAssignments: AssignmentItem[] = [];
    const allSyllabi: SyllabusItem[] = [];
    const allLabManuals: LabManualItem[] = [];
    const allTeachingSchemes: TeachingSchemeItem[] = [];
    subjectDetailResults.forEach((det, idx) => {
      if (!det) return;
      const sem = detailTargets[idx]?.semester;
      allNotes.push(...det.notes);
      allAssignments.push(
        ...det.assignments.map((a) => (sem ? { ...a, semester: sem } : a)),
      );
      allSyllabi.push(...det.syllabi);
      allLabManuals.push(...det.labManuals);
      allTeachingSchemes.push(...det.teachingSchemes);
    });

    // Deduplicate notes by subject+title
    const seenNotes = new Set<string>();
    academic.recentContent = allNotes.filter((item) => {
      const k = `${item.subject}|${item.title}`.toLowerCase();
      if (seenNotes.has(k)) return false;
      seenNotes.add(k);
      return true;
    });
    academic.assignments = allAssignments;
    academic.syllabi = allSyllabi;
    academic.labManuals = allLabManuals;
    academic.teachingSchemes = allTeachingSchemes;

    // Fallback: if StudentHome reported 0% for a subject, derive completion % from #syllabus or #teaching-scheme
    academic.subjects = academic.subjects.map((sub) => {
      if (sub.syllabusPct > 0) return sub;
      const key = sub.shortCode.toUpperCase();
      const subUnits = allSyllabi.filter((u) => u.subjectShort.toUpperCase() === key);
      if (subUnits.length > 0) {
        const completed = subUnits.filter((u) => /complete|done/i.test(u.status)).length;
        if (completed > 0) {
          return { ...sub, syllabusPct: Math.round((completed / subUnits.length) * 100) };
        }
      }
      const subSchemes = allTeachingSchemes.filter((t) => t.subjectShort.toUpperCase() === key);
      if (subSchemes.length > 0) {
        const completed = subSchemes.filter(
          (t) => Boolean(t.completedDate) || /complete|done|covered/i.test(t.status),
        ).length;
        if (completed > 0) {
          return { ...sub, syllabusPct: Math.round((completed / subSchemes.length) * 100) };
        }
      }
      return sub;
    });

    // Enrich exam & routine full names, rooms, and multi-source full faculty names
    const nameByShort = new Map(academic.subjects.map((s) => [s.shortCode.toUpperCase(), s.fullName]));
    const courseCodeByShort = new Map(academic.subjects.map((s) => [s.shortCode.toUpperCase(), s.courseCode]));
    const exams = examsRaw.map((ex) => ({
      ...ex,
      subjectName: nameByShort.get(ex.subjectShort.toUpperCase()) || ex.subjectName,
    }));

    const roomByDaySubStart = new Map<string, string>();
    const roomByDaySub = new Map<string, string>();
    const roomBySubKind = new Map<string, string>();
    const roomBySub = new Map<string, string>();
    const facultyBySubject: Record<string, string> = {};
    const facultyPriority = new Map<string, number>();

    const studentNameNorm = (profileParsed.fullName || dash.userName || '').trim().toLowerCase();
    const isStudentSelf = (candidate: string): boolean =>
      Boolean(studentNameNorm && candidate.trim().toLowerCase() === studentNameNorm);

    const recordFullFaculty = (
      rawKey: string | undefined,
      rawFac: string | undefined,
      priority: number,
    ) => {
      if (!rawKey || !rawFac) return;
      const cleanFac = sanitizeFacultyName(rawFac);
      if (!cleanFac || !isFullFacultyName(cleanFac) || isStudentSelf(cleanFac)) return;
      const formatted = formatFacultyDisplayName(cleanFac);
      const key = rawKey.trim().replace(/\s+/g, ' ').toUpperCase();
      if (!key) return;
      const prevRank = facultyPriority.get(key) ?? 99;
      const prev = facultyBySubject[key];
      if (!prev || priority < prevRank || (priority === prevRank && isBetterFacultyName(formatted, prev))) {
        facultyBySubject[key] = formatted;
        facultyPriority.set(key, priority);
      }
    };

    // Priority 0: StudentHome.aspx sidebar Faculties avatars (full names across all subjects,
    // even those not scheduled in the Daily Timetable) — parsed once inside parseAcademicHome()
    for (const [k, fac] of Object.entries(sidebarFaculties)) {
      recordFullFaculty(k, fac, 0);
    }
    for (const sub of academic.subjects) {
      const sKey = sub.shortCode.trim().toUpperCase();
      const cKey = sub.courseCode.trim().toUpperCase();
      const matched = sidebarFaculties[cKey] || sidebarFaculties[sKey];
      if (matched) {
        recordFullFaculty(sKey, matched, 0);
        recordFullFaculty(cKey, matched, 0);
        recordFullFaculty(sub.fullName, matched, 0);
      }
    }

    // Priority 1: StudentMasterTimeTable.aspx (a[id$="_LinkButton3"] title across Mon..Sun)
    for (const w of weeklyRoutine) {
      const code = w.subjectShort.trim().toUpperCase();
      recordFullFaculty(code, w.faculty, 1);
      recordFullFaculty(courseCodeByShort.get(code), w.faculty, 1);
      recordFullFaculty(nameByShort.get(code) || w.subjectName, w.faculty, 1);
    }

    // Priority 2: TimeTable.aspx (td.four across Mon..Sun)
    for (const d of allWeekDailySlots) {
      const code = d.subjectShort.trim().toUpperCase();
      if (!code) continue;
      const kind = normalizeLectureKind(d.lectureType);
      recordFullFaculty(code, d.faculty, 2);
      recordFullFaculty(courseCodeByShort.get(code), d.faculty, 2);
      recordFullFaculty(nameByShort.get(code) || d.subjectName, d.faculty, 2);
      if (d.room) {
        roomByDaySubStart.set(`${d.dayIndex}|${code}|${d.startMins}`, d.room);
        if (!roomByDaySub.has(`${d.dayIndex}|${code}`)) roomByDaySub.set(`${d.dayIndex}|${code}`, d.room);
        if (!roomBySubKind.has(`${code}|${kind}`)) roomBySubKind.set(`${code}|${kind}`, d.room);
        if (!roomBySub.has(code)) roomBySub.set(code, d.room);
      }
    }

    // Priority 3: Parsed assignment cards (Faculty Name.: <name> on StudentSubjectDetails.aspx)
    for (const asg of allAssignments) {
      if (!asg.faculty) continue;
      const code = asg.subjectShort.trim().toUpperCase();
      if (!code) continue;
      recordFullFaculty(code, asg.faculty, 3);
      recordFullFaculty(courseCodeByShort.get(code), asg.faculty, 3);
      recordFullFaculty(nameByShort.get(code), asg.faculty, 3);
    }

    const pickFacultyForCode = (code: string, current: string, fullSubjectName?: string): string => {
      const cCode = courseCodeByShort.get(code) || '';
      const fName = (fullSubjectName || nameByShort.get(code) || '').toUpperCase();
      const fromMap =
        (cCode ? facultyBySubject[cCode.toUpperCase()] : undefined) ||
        facultyBySubject[code] ||
        (fName ? facultyBySubject[fName] : undefined);
      if (fromMap && !isStudentSelf(fromMap)) return fromMap;
      const sanitized = sanitizeFacultyName(current);
      if (!sanitized || isStudentSelf(sanitized)) return '';
      if (isFullFacultyName(sanitized)) return formatFacultyDisplayName(sanitized);
      return sanitized;
    };

    const weeklyByDay = new Map<number, RoutineSlot[]>();
    for (const slot of weeklyRoutine) {
      const arr = weeklyByDay.get(slot.dayIndex) ?? [];
      arr.push(slot);
      weeklyByDay.set(slot.dayIndex, arr);
    }

    const dailyByDay = new Map<number, RoutineSlot[]>();
    for (const slot of allWeekDailySlots) {
      const arr = dailyByDay.get(slot.dayIndex) ?? [];
      arr.push(slot);
      dailyByDay.set(slot.dayIndex, arr);
    }

    const enrichedWeekly: RoutineSlot[] = [];
    for (const dayIdx of [1, 2, 3, 4, 5, 6, 0]) {
      const wList = weeklyByDay.get(dayIdx) ?? [];
      const dList = dailyByDay.get(dayIdx) ?? [];

      if (wList.length > 0) {
        const mergedDay: RoutineSlot[] = wList.map((slot) => {
          const code = slot.subjectShort.trim().toUpperCase();
          const kind = normalizeLectureKind(slot.lectureType);
          const matchedRoom =
            slot.room ||
            roomByDaySubStart.get(`${slot.dayIndex}|${code}|${slot.startMins}`) ||
            roomByDaySub.get(`${slot.dayIndex}|${code}`) ||
            roomBySubKind.get(`${code}|${kind}`) ||
            roomBySub.get(code) ||
            '';
          const resolvedFullName = nameByShort.get(code) || slot.subjectName;
          return {
            ...slot,
            subjectName: resolvedFullName,
            room: matchedRoom,
            faculty: pickFacultyForCode(code, slot.faculty, resolvedFullName),
          };
        });

        for (const ds of dList) {
          const dCode = ds.subjectShort.trim().toUpperCase();
          const exists = mergedDay.some(
            (m) =>
              m.subjectShort.trim().toUpperCase() === dCode &&
              Math.abs(m.startMins - ds.startMins) <= 15,
          );
          if (!exists) {
            const resolvedFullName = nameByShort.get(dCode) || ds.subjectName;
            mergedDay.push({
              ...ds,
              subjectName: resolvedFullName,
              faculty: pickFacultyForCode(dCode, ds.faculty, resolvedFullName),
            });
          }
        }

        mergedDay.sort((a, b) => a.startMins - b.startMins);
        enrichedWeekly.push(...mergedDay);
      } else if (dList.length > 0) {
        const daySlots = dList
          .map((ds) => {
            const code = ds.subjectShort.trim().toUpperCase();
            const resolvedFullName = nameByShort.get(code) || ds.subjectName;
            return {
              ...ds,
              subjectName: resolvedFullName,
              faculty: pickFacultyForCode(code, ds.faculty, resolvedFullName),
            };
          })
          .sort((a, b) => a.startMins - b.startMins);
        enrichedWeekly.push(...daySlots);
      }
    }

    const enrichedDaily = dailyRoutine.map((slot) => {
      const code = slot.subjectShort.trim().toUpperCase();
      const resolvedFullName = nameByShort.get(code) || slot.subjectName;
      return {
        ...slot,
        subjectName: resolvedFullName,
        faculty: pickFacultyForCode(code, slot.faculty, resolvedFullName),
      };
    });

    academic.subjects = academic.subjects.map((sub) => {
      const sKey = sub.shortCode.trim().toUpperCase();
      const fullFac = pickFacultyForCode(sKey, sub.faculty || '', sub.fullName);
      return fullFac ? { ...sub, faculty: fullFac } : sub;
    });

    const dateLogs: Record<string, LectureLogEntry[]> = {};
    dateLogs[attParsed.todayIso] = attParsed.todayLectures;
    if (attParsed.yestIso) {
      dateLogs[attParsed.yestIso] = attParsed.yesterdayLectures;
    }

    const cgpaParsed = validSpiRes ? parseSpiCpi(validSpiRes.text) : 'N/A';
    const spiCpiHistory = validSpiRes ? parseSpiCpiHistory(validSpiRes.text) : [];
    let finalResults = validFinalResultRes ? parseFinalResultPage(validFinalResultRes.text) : [];
    for (const f of finalResults) addResultSemester(f.semester);
    // Pull previous semester provisional final results when FinalResult.aspx exposes tabs or dropdown
    if (validFinalResultRes) {
      const allFrTargets = extractFinalResultPostbackTargets(validFinalResultRes.text);
      for (const tgt of allFrTargets) addResultSemester(tgt.semester);
      if (syncMode === 'full') {
        // Always re-crawl inactive Final Result postback targets on Full Sync (newest semester first)
        // so newly published provisional results or corrected grades update immediately.
        const frTargets = allFrTargets
          .filter((t) => !t.isActive)
          .sort((a, b) => getSemesterNumber(b.semester) - getSemesterNumber(a.semester))
          .slice(0, 12);
        let frInputs = extractHiddenInputs(validFinalResultRes.text);
        if (frTargets.length > 0 && frInputs['__VIEWSTATE']) {
          const finalDeadlineMs = requestDeadlineMs - 4_000;
          for (const tgt of frTargets) {
            if (Date.now() > finalDeadlineMs) break;
            const form = new URLSearchParams();
            form.set('__EVENTTARGET', tgt.target);
            form.set('__EVENTARGUMENT', tgt.kind === 'postback' ? tgt.value : '');
            form.set('__LASTFOCUS', '');
            form.set('__VIEWSTATE', frInputs['__VIEWSTATE'] || '');
            form.set('__VIEWSTATEGENERATOR', frInputs['__VIEWSTATEGENERATOR'] || '');
            form.set('__EVENTVALIDATION', frInputs['__EVENTVALIDATION'] || '');
            if (tgt.kind === 'select') {
              form.set(tgt.target, tgt.value);
            }
            const frRes = await fetchWithJar(jar, `${BASE}/FinalResult.aspx`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: `${BASE}/FinalResult.aspx`,
              },
              body: form.toString(),
            }).catch(() => null);
            if (!frRes || isErpAuthRedirect(frRes)) break;
            const nextInputs = extractHiddenInputs(frRes.text);
            if (nextInputs['__VIEWSTATE']) frInputs = nextInputs;
            const parsedFr = parseFinalResultPage(frRes.text).map((item) => ({
              ...item,
              semester: item.semester && item.semester !== 'Latest Semester' ? item.semester : tgt.semester,
            }));
            for (const f of parsedFr) addResultSemester(f.semester);
            finalResults = mergeFinalResults(finalResults, parsedFr);
          }
        }
      }
    }
    const resultSemesters = Array.from(discoveredResultSemesters.values()).sort(
      (a, b) => getSemesterNumber(a) - getSemesterNumber(b),
    );
    const moduleStatus: SyncModuleStatus = {
      chartData: Boolean(validChartRes),
      weeklyRoutine: syncMode === 'full' && (Boolean(validWeekTtRes) || enrichedWeekly.length > 0),
      dailyRoutine: Boolean(validDailyTtRes),
      profile: syncMode === 'full' && Boolean(validProfileRes),
      fees: syncMode === 'full' && Boolean(validFeesPendingRes || validFeesPaidRes),
      feesPending: syncMode === 'full' && Boolean(validFeesPendingRes),
      feesPaid: syncMode === 'full' && Boolean(validFeesPaidRes),
      results: syncMode === 'full' && Boolean(validResultsRes),
      exams: syncMode === 'full' && Boolean(validExamRes),
      notices: syncMode === 'full' && Boolean(validNoticesRes),
      holidays: syncMode === 'full' && Boolean(validHolidaysRes),
      academic: syncMode === 'full' && Boolean(validAcademicRes),
      subjectDetails:
        syncMode === 'full' &&
        (detailTargets.length === 0 || settledDetailsCount > 0),
      finalResults: syncMode === 'full' && Boolean(validFinalResultRes),
    };

    const snapshot: PortalSnapshot = {
      mode: 'live',
      syncedAt: new Date().toISOString(),
      identity: {
        name: profileParsed.fullName || dash.userName || studentId,
        studentId: profileParsed.studentId || studentId,
        rollNo: profileParsed.rollNo || '',
        enrollmentNo: profileParsed.enrollmentNo || dash.enrollmentNo || '',
        program: profileParsed.program || '',
        semester: profileParsed.semester || 'SEM 1',
        session: profileParsed.academicYear || '2026-27',
        classSection: dash.classSection,
        labBatch: dash.labBatch,
        instituteEmail: dash.instituteEmail,
        cgpa: dash.currentCpi || cgpaParsed,
        photoDataUrl,
        verifiedAt: new Date().toISOString(),
      },
      mentor: dash.mentor,
      profile: profileParsed.profile,
      overallPortalPct: attParsed.overallPortalPct || dash.overallPortalPct,
      chartData,
      todayLectures: attParsed.todayLectures,
      yesterdayLectures: attParsed.yesterdayLectures,
      dateLogs,
      weeklyRoutine: enrichedWeekly,
      dailyRoutine: enrichedDaily,
      exams,
      results,
      fees: [...pendingFees, ...paidFees],
      events: dash.events,
      notices: validNoticesRes ? parseNotices(validNoticesRes.text) : [],
      holidays: validHolidaysRes ? parseHolidays(validHolidaysRes.text) : [],
      academic,
      facultyBySubject,
      spiCpiHistory,
      finalResults,
      ...(resultSemesters.length > 0 ? { resultSemesters } : {}),
    };

    const res = NextResponse.json(
      { snapshot, syncMode, moduleStatus },
      { headers: NO_STORE_HEADERS },
    );
    if (explicitLogin || sessionRefreshed || jar.isDirty()) {
      await attachSessionCookie(
        res,
        {
          studentId,
          password: sessionPassword,
          cookies: jar.serialize(),
          issuedAt: explicitLogin ? Date.now() : (existingSession?.issuedAt ?? Date.now()),
          remember: rememberSession,
          sessionId: explicitLogin ? undefined : existingSession?.sessionId,
        },
        req,
      );
    }
    logErpEvent({
      route: '/api/portal/sync',
      syncMode,
      status: 200,
      durationMs: Date.now() - startedAt,
      moduleStatus,
    });
    return res;
  } catch (err) {
    if (err instanceof SessionStoreUnavailableError) {
      logErpEvent({
        route: '/api/portal/sync',
        syncMode: syncModeForLog,
        status: 503,
        errorCode: 'SESSION_STORE_UNAVAILABLE',
        durationMs: Date.now() - startedAt,
      });
      return sessionStoreUnavailableResponse();
    }
    const status = err instanceof ErpError ? err.status : 500;
    logErpEvent({
      route: '/api/portal/sync',
      syncMode: syncModeForLog,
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
      { error: 'Failed to sync CGC portal' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
