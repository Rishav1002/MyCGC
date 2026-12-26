import { getSemesterNumber, normalizeSemesterLabel } from '@/lib/attendance-math';
import type {
  ExamDateItem,
  ExamResultGroup,
  FinalProvisionalResult,
  PortalSnapshot,
  SemesterArchiveRecord,
  SpiCpiEntry,
} from '@/types/portal';

/** Merges MST/internal result groups across syncs without dropping previous semesters. */
export function mergeExamResultGroups(
  prev: ExamResultGroup[] | undefined,
  fresh: ExamResultGroup[] | undefined,
): ExamResultGroup[] {
  const byKey = new Map<string, ExamResultGroup>();
  const put = (group: ExamResultGroup, overwrite: boolean) => {
    const sem = normalizeSemesterLabel(group.semester) || group.semester || 'Sem 1';
    const examType = (group.examType || '').trim();
    if (!examType || !group.subjects.length) return;
    const key = `${sem.toLowerCase()}||${examType.toLowerCase()}`;
    if (overwrite || !byKey.has(key)) {
      byKey.set(key, { ...group, semester: sem, examType });
    }
  };
  for (const g of prev ?? []) put(g, false);
  for (const g of fresh ?? []) put(g, true);
  return Array.from(byKey.values()).sort((a, b) => {
    const semDiff = getSemesterNumber(a.semester) - getSemesterNumber(b.semester);
    if (semDiff !== 0) return semDiff;
    return a.examType.localeCompare(b.examType);
  });
}

/** Merges provisional final results across syncs without dropping previous semesters. */
export function mergeFinalResults(
  prev: FinalProvisionalResult[] | undefined,
  fresh: FinalProvisionalResult[] | undefined,
): FinalProvisionalResult[] {
  const byKey = new Map<string, FinalProvisionalResult>();
  const put = (res: FinalProvisionalResult, overwrite: boolean) => {
    const sem = normalizeSemesterLabel(res.semester) || res.semester || 'Latest Semester';
    const key = sem.toLowerCase();
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...res, semester: sem });
      return;
    }
    if (overwrite && (res.subjects.length > 0 || res.sgpa || res.cgpa)) {
      byKey.set(key, {
        ...existing,
        ...res,
        semester: sem,
        subjects: res.subjects.length > 0 ? res.subjects : existing.subjects,
      });
    }
  };
  for (const r of prev ?? []) put(r, false);
  for (const r of fresh ?? []) put(r, true);
  return Array.from(byKey.values()).sort(
    (a, b) => getSemesterNumber(a.semester) - getSemesterNumber(b.semester),
  );
}

/** Merges SPI/CPI history by semester, sorted numerically. */
export function mergeSpiCpiHistory(
  prev: SpiCpiEntry[] | undefined,
  fresh: SpiCpiEntry[] | undefined,
): SpiCpiEntry[] {
  const byKey = new Map<string, SpiCpiEntry>();
  const put = (entry: SpiCpiEntry, overwrite: boolean) => {
    const sem = normalizeSemesterLabel(entry.semester) || entry.semester;
    const key = sem.toLowerCase();
    if (overwrite || !byKey.has(key)) {
      byKey.set(key, { ...entry, semester: sem });
    }
  };
  for (const e of prev ?? []) put(e, false);
  for (const e of fresh ?? []) put(e, true);
  return Array.from(byKey.values()).sort(
    (a, b) => getSemesterNumber(a.semester) - getSemesterNumber(b.semester),
  );
}

/** Merges exam datesheets without losing past exams when ERP publishes a new semester. */
export function mergeExamDatesheets(
  prev: ExamDateItem[] | undefined,
  fresh: ExamDateItem[] | undefined,
): ExamDateItem[] {
  const byKey = new Map<string, ExamDateItem>();
  const keyOf = (ex: ExamDateItem) =>
    `${(ex.subjectCode || ex.subjectShort).trim().toUpperCase()}||${(ex.isoDate || ex.dateStr).trim()}||${(ex.examType || '').trim().toUpperCase()}`;

  for (const ex of prev ?? []) byKey.set(keyOf(ex), ex);
  for (const ex of fresh ?? []) byKey.set(keyOf(ex), ex);
  return Array.from(byKey.values()).sort((a, b) =>
    (a.isoDate || '').localeCompare(b.isoDate || ''),
  );
}

/** Creates an immutable snapshot archive record for a semester's attendance and academic data. */
export function buildArchiveFromSnapshot(
  snap: PortalSnapshot,
  overrideSemester?: string,
  semesterStart?: string,
): SemesterArchiveRecord {
  const semester =
    normalizeSemesterLabel(overrideSemester || snap.identity.semester) ||
    snap.identity.semester ||
    'Sem 1';
  const semNum = getSemesterNumber(semester);
  const matchingResults = snap.results.filter(
    (r) => !semNum || getSemesterNumber(r.semester) === semNum,
  );
  const matchingFinal = (snap.finalResults ?? []).filter(
    (r) => !semNum || getSemesterNumber(r.semester) === semNum,
  );

  return {
    semester,
    ...(snap.identity.session ? { session: snap.identity.session } : {}),
    ...(semesterStart ? { semesterStart } : {}),
    archivedAt: new Date().toISOString(),
    overallPortalPct: snap.overallPortalPct,
    chartData: {
      subjects: [...snap.chartData.subjects],
      lab: [...snap.chartData.lab],
      theory: [...snap.chartData.theory],
      workshop: [...snap.chartData.workshop],
    },
    dateLogs: { ...snap.dateLogs },
    weeklyRoutine: [...snap.weeklyRoutine],
    ...(snap.academic.subjects.length > 0
      ? { academicSubjects: [...snap.academic.subjects] }
      : {}),
    ...(snap.facultyBySubject
      ? { facultyBySubject: { ...snap.facultyBySubject } }
      : {}),
    ...(snap.exams.length > 0 ? { exams: [...snap.exams] } : {}),
    ...(matchingResults.length > 0 ? { results: matchingResults } : {}),
    ...(matchingFinal.length > 0 ? { finalResults: matchingFinal } : {}),
  };
}

/** Merges saved semester archive records without losing historical date logs or results. */
export function mergeSemesterArchives(
  prev: Record<string, SemesterArchiveRecord> | undefined,
  incoming: Record<string, SemesterArchiveRecord> | undefined,
): Record<string, SemesterArchiveRecord> {
  const out: Record<string, SemesterArchiveRecord> = { ...(prev ?? {}) };
  for (const [rawKey, rec] of Object.entries(incoming ?? {})) {
    const key = normalizeSemesterLabel(rawKey || rec.semester) || rawKey;
    const existing = out[key];
    if (!existing) {
      out[key] = { ...rec, semester: key };
      continue;
    }
    const useIncomingAttendance =
      rec.overallPortalPct > 0 ||
      Object.keys(rec.dateLogs).length >= Object.keys(existing.dateLogs).length;
    out[key] = {
      ...existing,
      ...rec,
      semester: key,
      overallPortalPct: useIncomingAttendance
        ? rec.overallPortalPct || existing.overallPortalPct
        : existing.overallPortalPct,
      chartData:
        rec.chartData.subjects.length > 0 ? rec.chartData : existing.chartData,
      dateLogs: { ...existing.dateLogs, ...rec.dateLogs },
      weeklyRoutine:
        rec.weeklyRoutine.length > 0 ? rec.weeklyRoutine : existing.weeklyRoutine,
      exams: mergeExamDatesheets(existing.exams, rec.exams),
      results: mergeExamResultGroups(existing.results, rec.results),
      finalResults: mergeFinalResults(existing.finalResults, rec.finalResults),
    };
  }
  return out;
}

/**
 * Detects whether a sync rolled over to a new semester or reset ERP attendance to 0%,
 * signaling that `prev` must be safely archived before applying `fresh`.
 */
export function detectSemesterRollover(
  prev: PortalSnapshot,
  fresh: PortalSnapshot,
): { shouldArchive: boolean; semChanged: boolean; archiveKey: string } {
  const prevSem = normalizeSemesterLabel(prev.identity.semester);
  const freshSem = normalizeSemesterLabel(fresh.identity.semester);
  const prevNum = getSemesterNumber(prevSem);
  const freshNum = getSemesterNumber(freshSem);

  const semChanged = Boolean(
    prevSem &&
      freshSem &&
      ((prevNum > 0 && freshNum > 0 && prevNum !== freshNum) ||
        prevSem.toLowerCase() !== freshSem.toLowerCase()),
  );

  const prevHasAttendance =
    prev.overallPortalPct > 10 ||
    prev.chartData.subjects.length > 0 ||
    Object.keys(prev.dateLogs).length >= 5;

  const freshResetToZero =
    fresh.overallPortalPct === 0 && fresh.chartData.subjects.length === 0;

  const shouldArchive =
    prevHasAttendance && (semChanged || freshResetToZero);

  return {
    shouldArchive,
    semChanged,
    archiveKey: prevSem || 'Sem 1',
  };
}
