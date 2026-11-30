import { NextResponse } from 'next/server';
import {
  ErpError,
  extractHiddenInputs,
  fetchWithJar,
  isErpAuthRedirect,
  loginToCgcPortal,
} from '@/lib/erp/client';
import {
  attachSessionCookie,
  NO_STORE_HEADERS,
  resolvePortalCredentials,
  sealCredentials,
} from '@/lib/erp/session';
import {
  isValidAttendancePageHtml,
  parseAcademicHome,
  parseAttendancePage,
  parseChartData,
  parseDailyTimeTable,
  parseDashboard,
  parseEcontentPage,
  parseExamDatesheet,
  parseFeesPaid,
  parseFeesPending,
  parseHolidays,
  parseNotices,
  parseProfile,
  parseResults,
  parseSpiCpi,
  parseSubjectDetailsPage,
  parseWeeklyTimeTable,
} from '@/lib/erp/parsers';
import {
  formatDateMomentLl,
  getIstNowParts,
  getWeekWeekdayIsos,
  normalizeLectureKind,
} from '@/lib/attendance-math';
import type {
  AssignmentItem,
  EContentItem,
  LectureLogEntry,
  PortalSnapshot,
  RoutineSlot,
  SyllabusItem,
  SyncModuleStatus,
} from '@/types/portal';

export const maxDuration = 60;

const BASE = 'https://student.cgc.ac.in';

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
  try {
    const body = (await req.json().catch(() => null)) as {
      username?: unknown;
      password?: unknown;
      remember?: unknown;
      mode?: unknown;
    } | null;

    const creds = resolvePortalCredentials(req, body);
    if (!creds) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in.' },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    const { username, password } = creds;
    const explicitLogin =
      typeof body?.username === 'string' &&
      body.username.trim().length > 0 &&
      typeof body?.password === 'string' &&
      body.password.length > 0;
    const syncMode: 'quick' | 'full' = !explicitLogin && body?.mode === 'quick' ? 'quick' : 'full';
    const rememberSession = body?.remember !== false;

    const { jar, landingUrl } = await loginToCgcPortal(username, password);
    const dashRes = await fetchWithJar(jar, landingUrl.includes('Dashboard') ? landingUrl : `${BASE}/Dashboard.aspx`, {
      headers: { Referer: 'https://login.cgc.ac.in/' },
    });
    if (isErpAuthRedirect(dashRes)) {
      throw new ErpError('CGC ERP dashboard did not load cleanly. Please retry.', 502);
    }

    const dash = parseDashboard(dashRes.text);
    const istNow = getIstNowParts();
    const todayIso = istNow.isoDate;

    // Fetch core fast modules (and full static modules only when syncMode === 'full')
    const [
      spiRes,
      attRes,
      chartRes,
      dailyTtRes,
      noticesRes,
      weekTtRes,
      profileRes,
      feesPendingRes,
      resultsRes,
      examRes,
      holidaysRes,
      academicRes,
      econtentRes,
    ] = await Promise.all([
      fetchWithJar(jar, `${BASE}/Dashboard.aspx/GetStudentSPICPI`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Requested-With': 'XMLHttpRequest', Referer: `${BASE}/Dashboard.aspx` },
        body: '{}',
      }).catch(() => null),
      fetchWithJar(jar, `${BASE}/Attendance.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }),
      fetchWithJar(jar, `${BASE}/Attendance.aspx/ChartData`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Requested-With': 'XMLHttpRequest', Referer: `${BASE}/Attendance.aspx` },
      }).catch(() => null),
      fetchWithJar(jar, `${BASE}/TimeTable.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
      fetchWithJar(jar, `${BASE}/Notices.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/StudentMasterTimeTable.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/StudentMasterInfo.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/PrintFeesReceipt.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/StudentResult.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/ExamHallTicket.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/Holidays.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/AcademicDash/StudentUI/StudentHome.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
      syncMode === 'full'
        ? fetchWithJar(jar, `${BASE}/Econtent.aspx`, { headers: { Referer: `${BASE}/Dashboard.aspx` } }).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (isErpAuthRedirect(attRes) || !isValidAttendancePageHtml(attRes.text)) {
      throw new ErpError('CGC ERP attendance page could not be verified. Please retry.', 502);
    }

    const validSpiRes = okJsonRes(spiRes);
    const validChartRes = okJsonRes(chartRes);
    const validWeekTtRes = okHtmlRes(weekTtRes);
    const validDailyTtRes = okHtmlRes(dailyTtRes);
    const validProfileRes = okHtmlRes(profileRes);
    const validFeesPendingRes = okHtmlRes(feesPendingRes);
    const validResultsRes = okHtmlRes(resultsRes);
    const validExamRes = okHtmlRes(examRes);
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
    let photoDataUrl = dash.profileBase64Img;
    const photoPromise =
      syncMode === 'full' && !photoDataUrl && dash.headerAvatarSrc
        ? fetchWithJar(jar, new URL(dash.headerAvatarSrc, `${BASE}/`).toString(), {
            headers: { Referer: `${BASE}/Dashboard.aspx` },
          })
            .then(async (imgRes) => {
              if (
                imgRes.status !== 200 ||
                !imgRes.contentType.startsWith('image/') ||
                imgRes.contentType.toLowerCase().includes('svg')
              ) {
                return null;
              }
              const buf = await imgRes.arrayBuffer();
              return `data:${imgRes.contentType};base64,${Buffer.from(buf).toString('base64')}`;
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
      ? parseDailyTimeTable(validDailyTtRes.text, istNow.dayIndex, istNow.dayName)
      : [];

    // Fetch remaining Mon..Sat weekday rooms & full faculty from TimeTable.aspx during full sync
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const allWeekDailySlots: RoutineSlot[] = [...dailyRoutine];
    if (syncMode === 'full' && validDailyTtRes && weeklyRoutine.length > 0) {
      let ttInputs = extractHiddenInputs(validDailyTtRes.text);
      const scheduledDays = new Set(weeklyRoutine.map((s) => s.dayIndex));
      const otherWeekdays = getWeekWeekdayIsos(todayIso).filter(
        (w) => w.dayIndex !== istNow.dayIndex && scheduledDays.has(w.dayIndex),
      );
      if (ttInputs['__VIEWSTATE'] && otherWeekdays.length > 0) {
        for (const w of otherWeekdays) {
          const ttForm = new URLSearchParams();
          ttForm.set('__EVENTTARGET', '');
          ttForm.set('__EVENTARGUMENT', '');
          ttForm.set('__LASTFOCUS', '');
          if (ttInputs['Scriptmanager1'] !== undefined) {
            ttForm.set('Scriptmanager1', ttInputs['Scriptmanager1']);
          }
          ttForm.set('__VIEWSTATE', ttInputs['__VIEWSTATE'] || '');
          ttForm.set('__VIEWSTATEGENERATOR', ttInputs['__VIEWSTATEGENERATOR'] || '');
          ttForm.set('__EVENTVALIDATION', ttInputs['__EVENTVALIDATION'] || '');
          ttForm.set('ctl00$ContentPlaceHolder1$txtTimeTableDate', formatDateMomentLl(w.isoDate));
          ttForm.set('ctl00$ContentPlaceHolder1$btnView', 'View');

          const dayRes = await fetchWithJar(jar, `${BASE}/TimeTable.aspx`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: `${BASE}/TimeTable.aspx`,
            },
            body: ttForm.toString(),
          }).catch(() => null);

          if (!dayRes || isErpAuthRedirect(dayRes)) break;
          const nextInputs = extractHiddenInputs(dayRes.text);
          if (nextInputs['__VIEWSTATE']) {
            ttInputs = nextInputs;
          }
          const parsedDay = parseDailyTimeTable(
            dayRes.text,
            w.dayIndex,
            dayNames[w.dayIndex] ?? 'Monday',
          );
          allWeekDailySlots.push(...parsedDay);
        }
      }
    }

    const profileParsed = validProfileRes
      ? parseProfile(validProfileRes.text)
      : {
          profile: { academic: {}, personal: {}, contact: {} },
          studentId: username,
          rollNo: '',
          enrollmentNo: '',
          fullName: dash.userName || username,
          program: '',
          semester: '',
          academicYear: '',
        };
    const pendingFees = validFeesPendingRes ? parseFeesPending(validFeesPendingRes.text) : [];
    const paidFees = validFeesPaidRes ? parseFeesPaid(validFeesPaidRes.text) : [];
    const results = validResultsRes ? parseResults(validResultsRes.text) : [];
    const examsRaw = validExamRes ? parseExamDatesheet(validExamRes.text) : [];
    const academic = validAcademicRes
      ? parseAcademicHome(validAcademicRes.text)
      : { totalAssignments: 0, submittedAssignments: 0, subjects: [], recentContent: [], assignments: [], syllabi: [] };
    const econtentNotes = validEcontentRes ? parseEcontentPage(validEcontentRes.text) : [];

    // Bounded-concurrency (4 workers) subject detail fetches with 6.5s per-subject soft limit
    const detailTargets =
      syncMode === 'full'
        ? academic.subjects.filter((s) => s.detailUrl && s.detailUrl !== '#').slice(0, 12)
        : [];

    const subjectDetailResults = detailTargets.length
      ? await mapWithConcurrency(detailTargets, 4, (sub) =>
          Promise.race([
            fetchWithJar(jar, sub.detailUrl, {
              headers: { Referer: `${BASE}/AcademicDash/StudentUI/StudentHome.aspx` },
            })
              .then((r) =>
                isErpAuthRedirect(r) ? null : parseSubjectDetailsPage(r.text, sub.shortCode),
              )
              .catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500)),
          ]),
        )
      : [];
    const settledDetailsCount = subjectDetailResults.filter(Boolean).length;

    const allNotes: EContentItem[] = [...dash.recentContent, ...econtentNotes];
    const allAssignments: AssignmentItem[] = [];
    const allSyllabi: SyllabusItem[] = [];
    for (const det of subjectDetailResults) {
      if (!det) continue;
      allNotes.push(...det.notes);
      allAssignments.push(...det.assignments);
      allSyllabi.push(...det.syllabi);
    }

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

    // Enrich exam & routine full names, rooms, and full faculty from AcademicHub + TimeTable.aspx
    const nameByShort = new Map(academic.subjects.map((s) => [s.shortCode.toUpperCase(), s.fullName]));
    const exams = examsRaw.map((ex) => ({
      ...ex,
      subjectName: nameByShort.get(ex.subjectShort.toUpperCase()) || ex.subjectName,
    }));

    const roomByDaySubStart = new Map<string, string>();
    const roomByDaySub = new Map<string, string>();
    const roomBySubKind = new Map<string, string>();
    const roomBySub = new Map<string, string>();
    const facultyBySub = new Map<string, string>();

    for (const d of allWeekDailySlots) {
      const code = d.subjectShort.trim().toUpperCase();
      if (!code) continue;
      const kind = normalizeLectureKind(d.lectureType);
      if (d.faculty && (!facultyBySub.has(code) || d.faculty.length > (facultyBySub.get(code)?.length ?? 0))) {
        facultyBySub.set(code, d.faculty);
      }
      if (d.room) {
        roomByDaySubStart.set(`${d.dayIndex}|${code}|${d.startMins}`, d.room);
        if (!roomByDaySub.has(`${d.dayIndex}|${code}`)) roomByDaySub.set(`${d.dayIndex}|${code}`, d.room);
        if (!roomBySubKind.has(`${code}|${kind}`)) roomBySubKind.set(`${code}|${kind}`, d.room);
        if (!roomBySub.has(code)) roomBySub.set(code, d.room);
      }
    }

    const enrichedWeekly = weeklyRoutine.map((slot) => {
      const code = slot.subjectShort.trim().toUpperCase();
      const kind = normalizeLectureKind(slot.lectureType);
      const matchedRoom =
        slot.room ||
        roomByDaySubStart.get(`${slot.dayIndex}|${code}|${slot.startMins}`) ||
        roomByDaySub.get(`${slot.dayIndex}|${code}`) ||
        roomBySubKind.get(`${code}|${kind}`) ||
        roomBySub.get(code) ||
        '';
      const candFac = facultyBySub.get(code);
      const enrichedFaculty =
        candFac && (!slot.faculty || candFac.length > slot.faculty.length)
          ? candFac
          : slot.faculty;
      return {
        ...slot,
        subjectName: nameByShort.get(code) || slot.subjectName,
        room: matchedRoom,
        faculty: enrichedFaculty,
      };
    });
    const enrichedDaily = dailyRoutine.map((slot) => ({
      ...slot,
      subjectName: nameByShort.get(slot.subjectShort.toUpperCase()) || slot.subjectName,
    }));

    const dateLogs: Record<string, LectureLogEntry[]> = {};
    if (attParsed.todayLectures.length) dateLogs[attParsed.todayIso] = attParsed.todayLectures;
    if (attParsed.yestIso && attParsed.yesterdayLectures.length) {
      dateLogs[attParsed.yestIso] = attParsed.yesterdayLectures;
    }

    const cgpaParsed = validSpiRes ? parseSpiCpi(validSpiRes.text) : 'N/A';
    const moduleStatus: SyncModuleStatus = {
      chartData: Boolean(validChartRes),
      weeklyRoutine: syncMode === 'full' && Boolean(validWeekTtRes),
      dailyRoutine: Boolean(validDailyTtRes),
      profile: syncMode === 'full' && Boolean(validProfileRes),
      fees: syncMode === 'full' && Boolean(validFeesPendingRes && validFeesPaidRes),
      results: syncMode === 'full' && Boolean(validResultsRes),
      exams: syncMode === 'full' && Boolean(validExamRes),
      notices: Boolean(validNoticesRes),
      holidays: syncMode === 'full' && Boolean(validHolidaysRes),
      academic: syncMode === 'full' && Boolean(validAcademicRes),
      subjectDetails:
        syncMode === 'full' &&
        (detailTargets.length === 0 || settledDetailsCount === detailTargets.length),
    };

    const snapshot: PortalSnapshot = {
      mode: 'live',
      syncedAt: new Date().toISOString(),
      identity: {
        name: profileParsed.fullName || dash.userName || username,
        studentId: profileParsed.studentId || username,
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
    };

    const sessionToken = explicitLogin ? sealCredentials(creds) : undefined;
    const res = NextResponse.json(
      { snapshot, syncMode, moduleStatus, ...(sessionToken ? { sessionToken } : {}) },
      { headers: NO_STORE_HEADERS },
    );
    if (explicitLogin) {
      attachSessionCookie(res, creds, rememberSession, req);
    }
    return res;
  } catch (err) {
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
