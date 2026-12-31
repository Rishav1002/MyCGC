import type {
  AttendanceStatus,
  ExamDateItem,
  LectureLogEntry,
  PortalSnapshot,
  RoutineSlot,
  SubjectAttendance,
} from '@/types/portal';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function normalizeLectureKind(raw: string): 'Lab' | 'Workshop' | 'Theory' {
  const t = raw.trim().toLowerCase();
  if (t === 'l' || t === 'p' || t.includes('lab') || t.includes('prac')) return 'Lab';
  if (t === 'w' || t.includes('work')) return 'Workshop';
  return 'Theory';
}

/**
 * Returns wall-clock date parts in Asia/Kolkata (IST, UTC+05:30)
 * regardless of serverless host timezone.
 */
export function getIstNowParts(now: Date = new Date()): {
  isoDate: string;
  dayIndex: number;
  dayName: string;
} {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const dayIndex = ist.getUTCDay();
  return {
    isoDate: `${y}-${m}-${day}`,
    dayIndex,
    dayName: DAY_NAMES[dayIndex] ?? 'Sunday',
  };
}

/**
 * Derives the default semester start date from the current IST date:
 * - Jul 15 for Jul–Dec (odd semester)
 * - Jan 10 for Jan–Jun (even semester)
 */
export function getDefaultSemesterStart(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  return month >= 7 ? `${year}-07-15` : `${year}-01-10`;
}

/** Counts dates in [semesterStart .. endIso] missing from dateLogs. */
export function countMissingDates(
  dateLogs: Record<string, LectureLogEntry[]>,
  semesterStart: string,
  endIso: string,
): number {
  const allDates = buildDateRangeIso(semesterStart, endIso);
  if (!allDates.length) return 0;
  let missing = 0;
  for (const d of allDates) {
    if (!(d in dateLogs)) missing += 1;
  }
  return missing;
}

/** Returns ISO dates for the rolling recent window ending at endIso (inclusive). */
export function getRecentDeltaDates(endIso: string, days = 4): string[] {
  const base = new Date(`${endIso}T12:00:00`);
  if (Number.isNaN(base.getTime())) return [endIso];
  const out: string[] = [];
  for (let i = Math.max(1, days) - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    out.push(toLocalIsoDate(d));
  }
  return out;
}

/** Returns Mon..Sun (all 7 days) ISO dates for the week containing baseIsoDate. */
export function getWeekWeekdayIsos(baseIsoDate: string): { dayIndex: number; isoDate: string }[] {
  const anchor = new Date(`${baseIsoDate}T12:00:00Z`);
  if (Number.isNaN(anchor.getTime())) return [];
  const dow = anchor.getUTCDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(anchor);
  monday.setUTCDate(anchor.getUTCDate() + mondayOffset);
  const out: { dayIndex: number; isoDate: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    out.push({
      dayIndex: d.getUTCDay(),
      isoDate: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`,
    });
  }
  return out;
}

export interface AttendanceStats {
  pct: number;
  missed: number;
  safeToSkip: number;
  mustAttend: number;
  status: AttendanceStatus;
}

export function computeAttendanceStats(
  present: number,
  total: number,
  goalPct: number
): AttendanceStats {
  const safeGoal = Math.min(100, Math.max(1, goalPct));
  const pct = total > 0 ? (present / total) * 100 : 0;
  const safeToSkip =
    pct >= safeGoal ? Math.max(0, Math.floor((100 * present - safeGoal * total) / safeGoal)) : 0;
  const mustAttend =
    pct >= safeGoal || safeGoal >= 100
      ? 0
      : Math.max(0, Math.ceil((safeGoal * total - 100 * present) / (100 - safeGoal)));

  let status: AttendanceStatus = 'critical';
  if (pct >= safeGoal + 5) status = 'safe';
  else if (pct >= safeGoal) status = 'warning';

  return {
    pct,
    missed: Math.max(0, total - present),
    safeToSkip,
    mustAttend,
    status,
  };
}

/** Formats YYYY-MM-DD as Moment 'll' ("Nov 27, 2026") required by CGC Attendance.aspx. */
export function formatDateMomentLl(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function toLocalIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parses DD-MM-YYYY, DD-Mon-YYYY, DD Mon, YYYY, MM/DD/YYYY, or MMM D, YYYY into YYYY-MM-DD. */
export function parseFlexibleDateToIso(
  raw: string,
  slashOrder: 'dmy' | 'mdy' = 'dmy',
): string {
  const trimmed = raw.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const yyyy = dmy[3];
    let dd = first;
    let mm = second;
    if (slashOrder === 'mdy') {
      if (first <= 12 && second <= 31) {
        mm = first;
        dd = second;
      }
    } else if (first <= 12 && second > 12) {
      mm = first;
      dd = second;
    }
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }

  const dMonY = trimmed.match(/^(\d{1,2})[-\s]+([A-Za-z]{3,9})[-\s]+(\d{4})$/);
  if (dMonY) {
    const mIdx = MONTHS.findIndex((x) => x.toLowerCase() === dMonY[2].slice(0, 3).toLowerCase());
    if (mIdx >= 0) {
      return `${dMonY[3]}-${String(mIdx + 1).padStart(2, '0')}-${dMonY[1].padStart(2, '0')}`;
    }
  }

  const monDY = trimmed.match(/^([A-Za-z]{3,9})[-\s]+(\d{1,2})[-\s]+(\d{4})$/);
  if (monDY) {
    const mIdx = MONTHS.findIndex((x) => x.toLowerCase() === monDY[1].slice(0, 3).toLowerCase());
    if (mIdx >= 0) {
      return `${monDY[3]}-${String(mIdx + 1).padStart(2, '0')}-${monDY[2].padStart(2, '0')}`;
    }
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? '' : toLocalIsoDate(parsed);
}

export function buildDateRangeIso(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  const start = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${endIso}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return out;
  for (let cur = new Date(start), guard = 0; cur <= end && guard < 180; cur.setDate(cur.getDate() + 1), guard++) {
    out.push(toLocalIsoDate(cur));
  }
  return out;
}

export function parseTimeToMins(raw: string): number {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return 0;
  let h = Number(m[1]);
  const mins = Number(m[2]);
  const mer = m[3]?.toUpperCase();
  if (mer === 'PM' && h < 12) h += 12;
  if (mer === 'AM' && h === 12) h = 0;
  return h * 60 + mins;
}

export function parseTimeRange(range: string): { startMins: number; endMins: number } {
  const cleaned = range.replace(/\s*-\s*\(.*$/, '').trim();
  const parts = cleaned.split(/\s*(?:to|-|–)\s*/i);
  if (parts.length < 2) return { startMins: 0, endMins: 0 };
  let startMins = parseTimeToMins(parts[0]);
  let endMins = parseTimeToMins(parts[1]);
  // Portal daily timetable sometimes omits AM/PM (e.g. "1:35-2:20" afternoon)
  if (!/[AP]M/i.test(parts[0]) && startMins > 0 && startMins < 7 * 60) startMins += 12 * 60;
  if (!/[AP]M/i.test(parts[1]) && endMins > 0 && endMins < 7 * 60) endMins += 12 * 60;
  return { startMins, endMins };
}

export function formatMins12h(mins: number): string {
  const h24 = Math.floor(mins / 60);
  const m = String(mins % 60).padStart(2, '0');
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mer = h24 >= 12 ? 'PM' : 'AM';
  return `${h12}:${m} ${mer}`;
}

export interface TrendPoint {
  dateIso: string;
  label: string;
  pct: number;
  present: number;
  total: number;
}

const INVALID_FACULTY_RE =
  /weekly\s*lec|tba|n\/a|offline|lecture|syllabus|assignment|download|attendance|subject|course|semester|pending|null|undefined|faculties|faculty\s+name|^[-–—.:\s]+$|\b(?:submit|submission|due|deadline|oct|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|nov|dec|unit|chapter|module|notes|manual|lab\s*manual|tutorial|experiment|practical|ppt|pdf|doc|file|quiz|test|exam|mst|ese|paper|question|bank|solution|sheet|project|report|seminar|notice|circular|holiday|room|block|floor)\b/i;

const HONORIFIC_PREFIX_RE = /^(?:dr|prof|mr|mrs|ms|miss|er)\.?\s+/i;
const VALID_FACULTY_CHARS_RE = /^[A-Za-z][A-Za-z.\s'-]{1,60}$/;

/**
 * Rejects ERP column labels, placeholders, dates, deadlines, E-Content/assignment strings
 * (e.g. "Submit By 6th Oct", "Lab Manual", "Unit 4 Notes"), digits, and invalid punctuation.
 */
export function sanitizeFacultyName(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/^(?:faculty|teacher|instructor|taken\s*by|coordinator)\s*[:\-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (/\d/.test(cleaned)) return '';
  if (!VALID_FACULTY_CHARS_RE.test(cleaned)) return '';
  if (cleaned.split(' ').length > 6) return '';
  if (INVALID_FACULTY_RE.test(cleaned)) return '';
  return cleaned;
}

export function isFullFacultyName(name: string): boolean {
  const cleaned = sanitizeFacultyName(name);
  return cleaned.length > 5 && (cleaned.includes(' ') || cleaned.includes('.'));
}

function normalizeFacultyTitle(name: string): string {
  return sanitizeFacultyName(name);
}

/** Formats full uppercase ERP faculty names ("MR. VIJAY KUMAR") to Title Case ("Mr. Vijay Kumar"). */
export function formatFacultyDisplayName(name: string): string {
  const cleaned = normalizeFacultyTitle(name);
  if (!cleaned) return '';
  if (!isFullFacultyName(cleaned)) return cleaned.toUpperCase();
  return cleaned
    .split(' ')
    .map((word) => {
      if (!word) return '';
      if (/^[A-Za-z]\.?$/.test(word)) return `${word.charAt(0).toUpperCase()}${word.endsWith('.') ? '.' : ''}`;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function getInitialVariants(fullName: string): string[] {
  const stripped = fullName
    .replace(/\b(?:dr|mr|mrs|ms|miss|prof|er)\.?\s+/gi, ' ')
    .replace(/\./g, ' ')
    .trim();
  const words = stripped.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
  if (words.length === 0) return [];
  if (words.length === 1) {
    return Array.from(new Set([words[0][0].toUpperCase(), words[0].slice(0, 2).toUpperCase()]));
  }
  const all = words.map((w) => w[0].toUpperCase()).join('');
  const firstLast = `${words[0][0].toUpperCase()}${words[words.length - 1][0].toUpperCase()}`;
  return Array.from(new Set([all, firstLast]));
}

/**
 * Returns true if `candidate` is a better faculty name than `current`:
 * 1. Valid sanitized non-empty beats empty.
 * 2. Full name beats initials/short code.
 * 3. Honorific-prefixed name (Dr., Prof., Mr., etc.) beats non-honorific regardless of length.
 * 4. Same tier breaks ties by longer string length.
 */
export function isBetterFacultyName(candidate: string, current?: string | null): boolean {
  const cand = sanitizeFacultyName(candidate);
  if (!cand) return false;
  const cur = sanitizeFacultyName(current);
  if (!cur) return true;

  const candFull = isFullFacultyName(cand);
  const curFull = isFullFacultyName(cur);
  if (candFull && !curFull) return true;
  if (curFull && !candFull) return false;

  if (candFull && curFull) {
    const candHon = HONORIFIC_PREFIX_RE.test(cand);
    const curHon = HONORIFIC_PREFIX_RE.test(cur);
    if (candHon && !curHon) return true;
    if (curHon && !candHon) return false;
  }

  return cand.length > cur.length;
}

function chooseRicherFaculty(current: string | undefined, candidate: string): string {
  const cand = normalizeFacultyTitle(candidate);
  if (!cand) return sanitizeFacultyName(current);
  const cur = sanitizeFacultyName(current);
  if (!cur) return cand;
  return isBetterFacultyName(cand, cur) ? cand : cur;
}

export interface FacultyDirectory {
  byShort: Map<string, string>;
  initialsToFull: Map<string, Set<string>>;
}

export function isSameAsStudentName(candidate?: string | null, studentName?: string | null): boolean {
  if (!candidate || !studentName) return false;
  const a = candidate.replace(/\s+/g, ' ').trim().toLowerCase();
  const b = studentName.replace(/\s+/g, ' ').trim().toLowerCase();
  return Boolean(a && b && a === b);
}

/**
 * Builds a unified faculty lookup from verified timetable sources (facultyBySubject,
 * weeklyRoutine, dailyRoutine), rejecting any string matching the logged-in student's name.
 */
export function buildFacultyDirectory(snapshot: PortalSnapshot): FacultyDirectory {
  const byShort = new Map<string, string>();
  const initialsToFull = new Map<string, Set<string>>();
  const studentName = snapshot.identity?.name;

  const registerFull = (fullName: string) => {
    const cleanName = normalizeFacultyTitle(fullName);
    if (!isFullFacultyName(cleanName) || isSameAsStudentName(cleanName, studentName)) return;
    for (const init of getInitialVariants(cleanName)) {
      const set = initialsToFull.get(init) ?? new Set<string>();
      set.add(cleanName);
      initialsToFull.set(init, set);
    }
  };

  const registerSubjectFaculty = (rawKey: string | undefined, faculty: string | undefined) => {
    if (!rawKey || !faculty || isSameAsStudentName(faculty, studentName)) return;
    const key = rawKey.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!key) return;
    const chosen = chooseRicherFaculty(byShort.get(key), faculty);
    if (chosen && !isSameAsStudentName(chosen, studentName)) {
      byShort.set(key, chosen);
      registerFull(chosen);
    }
  };

  if (snapshot.facultyBySubject) {
    for (const [k, v] of Object.entries(snapshot.facultyBySubject)) {
      registerSubjectFaculty(k, v);
    }
  }

  for (const slot of [...snapshot.weeklyRoutine, ...snapshot.dailyRoutine]) {
    if (!slot.faculty) continue;
    registerSubjectFaculty(slot.subjectShort, slot.faculty);
    registerSubjectFaculty(slot.subjectName, slot.faculty);
  }

  return { byShort, initialsToFull };
}

/**
 * Resolves full faculty name in priority order:
 * 1. Exact match in facultyBySubject / routine / academic by courseCode, shortCode, or fullName
 * 2. Theory/Lab paired code match (e.g. APPL <-> APP, FAIL <-> FAI)
 * 3. Initials match against all known full faculty names in the snapshot
 * 4. Raw initials fallback only when no full name exists anywhere on the ERP
 */
export function resolveFacultyName(
  shortCode: string,
  fallbackInitials: string,
  directory: FacultyDirectory,
  courseCode?: string,
  fullName?: string,
): string {
  const code = shortCode.trim().toUpperCase();
  const cCode = courseCode?.trim().toUpperCase() || '';
  const fName = fullName?.trim().replace(/\s+/g, ' ').toUpperCase() || '';

  const directCandidates = [
    cCode ? directory.byShort.get(cCode) : undefined,
    code ? directory.byShort.get(code) : undefined,
    fName ? directory.byShort.get(fName) : undefined,
  ].filter((v): v is string => Boolean(v));

  const bestFullDirect = directCandidates.find((v) => isFullFacultyName(v));
  if (bestFullDirect) return formatFacultyDisplayName(bestFullDirect);

  const initKey = sanitizeFacultyName(fallbackInitials).replace(/[^A-Za-z]/g, '').toUpperCase();

  // Check Theory/Lab pair (e.g. APPL <-> APP, FAIL <-> FAI) when initials match or fallback is empty
  const pairedCode = code.endsWith('L') ? code.slice(0, -1) : `${code}L`;
  const paired = directory.byShort.get(pairedCode);
  if (paired && isFullFacultyName(paired)) {
    const pairedInits = getInitialVariants(paired);
    if (!initKey || pairedInits.includes(initKey)) {
      return formatFacultyDisplayName(paired);
    }
  }

  // Resolve unambiguous initials from known full faculty names across the snapshot
  if (initKey) {
    const matches = directory.initialsToFull.get(initKey);
    if (matches && matches.size === 1) {
      return formatFacultyDisplayName(Array.from(matches)[0]);
    }
  }

  const bestAnyDirect = directCandidates.map((c) => sanitizeFacultyName(c)).find(Boolean);
  if (bestAnyDirect) return formatFacultyDisplayName(bestAnyDirect);
  return sanitizeFacultyName(fallbackInitials);
}

/**
 * Reconciles date-wise lecture logs + ChartData + AcademicHub + Routine metadata
 * into exact per-subject Present/Absent/Total counts and daily cumulative trend.
 */
export function deriveSubjectsAndTrend(
  snapshot: PortalSnapshot,
  semesterStart?: string,
): {
  subjects: SubjectAttendance[];
  trend: TrendPoint[];
  overallPresent: number;
  overallTotal: number;
} {
  const counts = new Map<string, { present: number; absent: number; faculty: string; type: 'Theory' | 'Lab' | 'Workshop' }>();

  const validStart =
    semesterStart && /^\d{4}-\d{2}-\d{2}$/.test(semesterStart)
      ? semesterStart
      : undefined;
  const sortedDates = Object.keys(snapshot.dateLogs)
    .filter((d) => !validStart || d >= validStart)
    .sort();
  let cumPresent = 0;
  let cumTotal = 0;
  const trend: TrendPoint[] = [];

  for (const dateIso of sortedDates) {
    const entries = snapshot.dateLogs[dateIso] || [];
    if (!entries.length) continue;

    for (const entry of entries) {
      const code = entry.subjectShort.trim().toUpperCase();
      if (!code) continue;
      const cur = counts.get(code) || {
        present: 0,
        absent: 0,
        faculty: entry.facultyInitials,
        type: normalizeLectureKind(entry.lectureType),
      };
      if (entry.status === 'Present') {
        cur.present += 1;
        cumPresent += 1;
      } else {
        cur.absent += 1;
      }
      cumTotal += 1;
      if (entry.facultyInitials) {
        cur.faculty = chooseRicherFaculty(cur.faculty, entry.facultyInitials);
      }
      counts.set(code, cur);
    }

    const [, mm, dd] = dateIso.split('-').map(Number);
    trend.push({
      dateIso,
      label: `${String(dd || 1).padStart(2, '0')}/${String(mm || 1).padStart(2, '0')}`,
      pct: cumTotal > 0 ? Number(((cumPresent / cumTotal) * 100).toFixed(2)) : 0,
      present: cumPresent,
      total: cumTotal,
    });
  }

  const facultyDir = buildFacultyDirectory(snapshot);

  // Build academic lookup
  const academicByShort = new Map(
    snapshot.academic.subjects.map((s) => [s.shortCode.toUpperCase(), s])
  );

  // Build ChartData lookup
  const chartSubjects = snapshot.chartData.subjects || [];
  const chartPctMap = new Map<string, { pct: number; type: 'Theory' | 'Lab' | 'Workshop' }>();
  chartSubjects.forEach((code, idx) => {
    const lab = snapshot.chartData.lab[idx] || 0;
    const theory = snapshot.chartData.theory[idx] || 0;
    const workshop = snapshot.chartData.workshop[idx] || 0;
    const upper = code.toUpperCase();
    const type: 'Theory' | 'Lab' | 'Workshop' =
      lab > 0
        ? 'Lab'
        : workshop > 0
          ? 'Workshop'
          : theory > 0
            ? 'Theory'
            : counts.get(upper)?.type || (upper.endsWith('L') ? 'Lab' : 'Theory');
    chartPctMap.set(upper, { pct: Math.max(lab, theory, workshop), type });
  });

  const allCodes = new Set<string>([
    ...chartSubjects.map((s) => s.toUpperCase()),
    ...counts.keys(),
  ]);

  const subjects: SubjectAttendance[] = [];
  for (const code of allCodes) {
    const logStat = counts.get(code);
    const chart = chartPctMap.get(code);
    const acad = academicByShort.get(code);
    const present = logStat?.present ?? 0;
    const absent = logStat?.absent ?? 0;
    const total = present + absent;
    const portalPct =
      chart?.pct ?? (total > 0 ? Number(((present / total) * 100).toFixed(2)) : 0);

    const resolvedFac = resolveFacultyName(
      code,
      logStat?.faculty || '',
      facultyDir,
      acad?.courseCode,
      acad?.fullName,
    );
    const safeFaculty = isSameAsStudentName(resolvedFac, snapshot.identity?.name)
      ? sanitizeFacultyName(logStat?.faculty || '')
      : resolvedFac;

    subjects.push({
      shortCode: code,
      courseCode: acad?.courseCode || code,
      fullName: acad?.fullName || code,
      faculty: safeFaculty,
      type: chart?.type || logStat?.type || 'Theory',
      present,
      absent,
      total,
      portalPct,
      syllabusPct: acad?.syllabusPct,
      weeklyDays: acad?.weeklyDays,
    });
  }

  return {
    subjects,
    trend,
    overallPresent: cumPresent,
    overallTotal: cumTotal,
  };
}

export function computeExamStats(exams: ExamDateItem[], now = new Date()) {
  const sorted = [...exams].sort((a, b) => a.isoDate.localeCompare(b.isoDate));
  const todayIso = toLocalIsoDate(now);
  const upcoming = sorted.filter((e) => e.isoDate >= todayIso);
  const completedCount = sorted.length - upcoming.length;
  const nextExam = upcoming[0] || null;

  let daysUntilNext = 0;
  if (nextExam) {
    const diffMs = new Date(`${nextExam.isoDate}T09:30:00`).getTime() - now.getTime();
    daysUntilNext = Math.max(0, Math.ceil(diffMs / 86400000));
  }

  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const d1 = new Date(`${sorted[i - 1].isoDate}T00:00:00`).getTime();
    const d2 = new Date(`${sorted[i].isoDate}T00:00:00`).getTime();
    const gap = Math.max(0, Math.round((d2 - d1) / 86400000) - 1);
    gaps.push(gap);
  }

  const periodDays =
    sorted.length >= 2
      ? Math.max(
          1,
          Math.round(
            (new Date(`${sorted[sorted.length - 1].isoDate}T00:00:00`).getTime() -
              new Date(`${sorted[0].isoDate}T00:00:00`).getTime()) /
              86400000
          ) + 1
        )
      : 0;

  const avgGap = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0;

  return { sorted, nextExam, daysUntilNext, completedCount, remainingCount: upcoming.length, periodDays, avgGap, gaps };
}

const ROMAN_TO_SEM: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
};

const ROMAN_SEM_RE =
  /(?:^|[\s\-_.:(])(?:sem(?:ester)?\.?\s*[-:]?\s*)?(viii|vii|vi|iv|iii|ii|ix|x|v|i)(?:$|[\s\-_.:)])/i;

export function getSemesterNumber(raw?: string | null): number {
  const cleaned = (raw || '').trim();
  if (!cleaned) return 0;
  const digitMatch = cleaned.match(/(\d{1,2})/);
  if (digitMatch) {
    const n = Number(digitMatch[1]);
    return Number.isFinite(n) ? n : 0;
  }
  const romanMatch = cleaned.match(ROMAN_SEM_RE);
  if (romanMatch) {
    return ROMAN_TO_SEM[romanMatch[1].toLowerCase()] ?? 0;
  }
  return 0;
}

export function normalizeSemesterLabel(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  const digitMatch = cleaned.match(/(\d{1,2})/);
  if (
    digitMatch &&
    /^(?:sem(?:ester)?\.?[\s\-_.:]*)?\d{1,2}(?:st|nd|rd|th)?(?:\s*sem(?:ester)?\.?)?$/i.test(
      cleaned,
    )
  ) {
    const n = Number(digitMatch[1]);
    if (n >= 1 && n <= 12) {
      return `Sem ${n}`;
    }
  }
  const romanMatch = cleaned.match(
    /^(?:sem(?:ester)?\.?[\s\-_.:]*)?(viii|vii|vi|iv|iii|ii|ix|x|v|i)(?:\s*sem(?:ester)?\.?)?$/i,
  );
  if (romanMatch) {
    const n = ROMAN_TO_SEM[romanMatch[1].toLowerCase()];
    if (n) return `Sem ${n}`;
  }
  return cleaned;
}

export type ExamTimingState = 'live' | 'upcoming' | 'completed';

export interface ExamTimingInfo {
  state: ExamTimingState;
  startMins: number;
  endMins: number;
  minsRemaining: number;
  durationMins: number;
  progressPct: number;
  daysAway: number | null;
}

export function parseExamTimeRange(fromTime: string, toTime: string): {
  startMins: number;
  endMins: number;
} {
  const cleanFrom = (fromTime || '').replace(/^[:\s-]+/, '').trim();
  const cleanTo = (toTime || '').replace(/^[:\s-]+/, '').trim();
  if (!cleanFrom && !cleanTo) return { startMins: 0, endMins: 0 };

  let startMins = parseTimeToMins(cleanFrom);
  let endMins = parseTimeToMins(cleanTo);
  if (cleanFrom && !/[AP]M/i.test(cleanFrom) && startMins > 0 && startMins < 7 * 60) {
    startMins += 12 * 60;
  }
  if (cleanTo && !/[AP]M/i.test(cleanTo) && endMins > 0 && endMins < 7 * 60) {
    endMins += 12 * 60;
  }
  if (startMins > 0 && endMins > 0 && endMins <= startMins && !/[AP]M/i.test(cleanTo)) {
    endMins += 12 * 60;
  }
  return { startMins, endMins };
}

export function getExamTimingInfo(exam: ExamDateItem, now: Date = new Date()): ExamTimingInfo {
  const { startMins, endMins } = parseExamTimeRange(exam.fromTime, exam.toTime);
  const durationMins = endMins > startMins ? endMins - startMins : 0;
  const todayIso = toLocalIsoDate(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  if (!exam.isoDate) {
    return {
      state: 'upcoming',
      startMins,
      endMins,
      minsRemaining: 0,
      durationMins,
      progressPct: 0,
      daysAway: null,
    };
  }

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const dateMs = new Date(`${exam.isoDate}T00:00:00`).getTime();
  const daysAway = Number.isNaN(dateMs)
    ? null
    : Math.round((dateMs - todayStart.getTime()) / 86400000);

  if (exam.isoDate < todayIso) {
    return {
      state: 'completed',
      startMins,
      endMins,
      minsRemaining: 0,
      durationMins,
      progressPct: 100,
      daysAway,
    };
  }

  if (exam.isoDate > todayIso) {
    return {
      state: 'upcoming',
      startMins,
      endMins,
      minsRemaining: 0,
      durationMins,
      progressPct: 0,
      daysAway,
    };
  }

  // Same calendar day (today)
  if (startMins > 0 && endMins > startMins) {
    if (nowMins >= endMins) {
      return {
        state: 'completed',
        startMins,
        endMins,
        minsRemaining: 0,
        durationMins,
        progressPct: 100,
        daysAway: 0,
      };
    }
    if (nowMins >= startMins && nowMins < endMins) {
      const minsRemaining = Math.max(1, endMins - nowMins);
      const progressPct = Math.max(
        4,
        Math.min(100, ((nowMins - startMins) / durationMins) * 100),
      );
      return {
        state: 'live',
        startMins,
        endMins,
        minsRemaining,
        durationMins,
        progressPct,
        daysAway: 0,
      };
    }
  }

  return {
    state: 'upcoming',
    startMins,
    endMins,
    minsRemaining: 0,
    durationMins,
    progressPct: 0,
    daysAway: 0,
  };
}

/**
 * Returns true only when at least one current-semester end-sem exam exists
 * (on or after `semesterStart` when provided) and every one of them has finished.
 * Ignores MST/sessional/internal exams and previous semesters' completed exams.
 */
export function hasEndSemExamsFinished(
  exams: ExamDateItem[],
  semesterStart?: string,
  now: Date = new Date(),
): boolean {
  if (!exams.length) return false;
  const startIso =
    semesterStart && /^\d{4}-\d{2}-\d{2}$/.test(semesterStart) ? semesterStart : '';
  const endSemExams = exams.filter((ex) => {
    if (!/end|ese|final|external|university/i.test(ex.examType || '')) return false;
    if (startIso && ex.isoDate && ex.isoDate < startIso) return false;
    return true;
  });
  if (endSemExams.length === 0) return false;
  return endSemExams.every((ex) => getExamTimingInfo(ex, now).state === 'completed');
}

export function getNextRoutineSlot(slots: RoutineSlot[], now = new Date()): {
  live: RoutineSlot | null;
  next: RoutineSlot | null;
  remaining: RoutineSlot[];
} {
  const curMins = now.getHours() * 60 + now.getMinutes();
  const sorted = [...slots].sort((a, b) => a.startMins - b.startMins);
  let live: RoutineSlot | null = null;
  let next: RoutineSlot | null = null;
  const remaining: RoutineSlot[] = [];

  for (const s of sorted) {
    if (s.startMins <= curMins && curMins < s.endMins) {
      live = s;
    } else if (s.startMins > curMins) {
      if (!next) next = s;
      remaining.push(s);
    }
  }
  return { live, next, remaining };
}

/**
 * Returns the most recent `count` non-Sunday ISO dates ending at `todayIso`,
 * used by Quick Sync to pick up retroactive faculty attendance updates.
 */
export function getRecentWeekdayIsos(todayIso: string, count = 3): string[] {
  const safeCount = Math.max(0, Math.floor(count));
  if (safeCount === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return [];
  const d = new Date(`${todayIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return [];
  const out: string[] = [];
  for (let steps = 0; steps < safeCount + 7 && out.length < safeCount; steps++) {
    if (d.getDay() !== 0) {
      out.push(toLocalIsoDate(d));
    }
    d.setDate(d.getDate() - 1);
  }
  return out.reverse();
}

/**
 * Computes inclusive calendar days from the earliest recorded lecture day up to
 * `endIso` (e.g., today for Live mode or yesterday for ERP mode). Returns 0 when
 * no valid lecture dates exist.
 */
export function computeElapsedAttendanceDays(
  activeLogDates: string[],
  endIso: string,
): number {
  const uniqueSorted = Array.from(
    new Set(activeLogDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  ).sort();
  if (uniqueSorted.length === 0) return 0;

  const firstLectureIso = uniqueSorted[0];
  const startMs = new Date(`${firstLectureIso}T12:00:00`).getTime();
  const endMs = new Date(`${endIso}T12:00:00`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return uniqueSorted.length;
  }
  const days = Math.round((endMs - startMs) / 86400000) + 1;
  return Math.max(uniqueSorted.length, days);
}
