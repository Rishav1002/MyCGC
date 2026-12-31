import {
  getSemesterNumber,
  normalizeSemesterLabel,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import type {
  ExamDateItem,
  ExamResultGroup,
  FinalProvisionalResult,
  PortalSnapshot,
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

/**
 * Merges exam datesheets without losing past exams when ERP publishes a new semester.
 * When `replaceUpcoming` is true and `fresh` is non-empty, future exams (>= todayIso)
 * are replaced wholesale by `fresh` so rescheduled exam dates do not duplicate.
 */
export function mergeExamDatesheets(
  prev: ExamDateItem[] | undefined,
  fresh: ExamDateItem[] | undefined,
  options?: { replaceUpcoming?: boolean; todayIso?: string },
): ExamDateItem[] {
  const byKey = new Map<string, ExamDateItem>();
  const keyOf = (ex: ExamDateItem) =>
    `${(ex.subjectCode || ex.subjectShort).trim().toUpperCase()}||${(ex.isoDate || ex.dateStr).trim()}||${(ex.examType || '').trim().toUpperCase()}`;

  const replaceUpcoming = Boolean(options?.replaceUpcoming) && (fresh?.length ?? 0) > 0;
  const todayIso = options?.todayIso || toLocalIsoDate();

  for (const ex of prev ?? []) {
    if (replaceUpcoming && !(ex.isoDate && ex.isoDate < todayIso)) continue;
    byKey.set(keyOf(ex), ex);
  }
  for (const ex of fresh ?? []) byKey.set(keyOf(ex), ex);
  return Array.from(byKey.values()).sort((a, b) =>
    (a.isoDate || '').localeCompare(b.isoDate || ''),
  );
}

/**
 * Detects whether a sync rolled over to a new semester or switched to a disjoint
 * set of subjects so live attendance resets cleanly without mixing semesters.
 */
export function detectSemesterRollover(
  prev: PortalSnapshot,
  fresh: PortalSnapshot,
): { semChanged: boolean; subjectsChanged: boolean; freshResetToZero: boolean } {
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

  const prevSubjects = Array.from(
    new Set(
      (prev.chartData.subjects ?? [])
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
  const freshSubjects = Array.from(
    new Set(
      (fresh.chartData.subjects ?? [])
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean),
    ),
  );

  let subjectsChanged = false;
  if (prevSubjects.length >= 2 && freshSubjects.length >= 2) {
    const prevSet = new Set(prevSubjects);
    const hasOverlap = freshSubjects.some((code) => prevSet.has(code));
    subjectsChanged = !hasOverlap;
  }

  const freshResetToZero =
    fresh.overallPortalPct === 0 && (fresh.chartData.subjects?.length ?? 0) === 0;

  return { semChanged, subjectsChanged, freshResetToZero };
}
