'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildDateRangeIso,
  countMissingDates,
  getSemesterNumber,
  isBetterFacultyName,
  normalizeSemesterLabel,
  sanitizeFacultyName,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import {
  buildArchiveFromSnapshot,
  detectSemesterRollover,
  mergeExamDatesheets,
  mergeExamResultGroups,
  mergeFinalResults,
  mergeSemesterArchives,
  mergeSpiCpiHistory,
} from '@/lib/semester-archive';
import {
  loadCachedDateLogs,
  loadLastSyncMode,
  loadPersistentSemesterArchives,
  loadSemesterArchives,
  mergeFacultyMaps,
  saveCachedDateLogs,
  saveCachedSnapshot,
  saveLastFullSyncAt,
  saveLastSyncMode,
  savePersistentSemesterArchives,
  saveSemesterArchives,
} from '@/lib/storage';
import type { NavPage, PortalSnapshot, SyncModuleStatus } from '@/types/portal';

const BATCH_CHUNK_SIZE = 10;

function mergeRoutineByDay(
  prevWeekly: PortalSnapshot['weeklyRoutine'],
  freshWeekly: PortalSnapshot['weeklyRoutine'],
  freshDaily: PortalSnapshot['dailyRoutine'],
  preserveWeekly: boolean,
): PortalSnapshot['weeklyRoutine'] {
  const byDay = new Map<number, PortalSnapshot['weeklyRoutine']>();
  for (const slot of prevWeekly) {
    const arr = byDay.get(slot.dayIndex) ?? [];
    arr.push(slot);
    byDay.set(slot.dayIndex, arr);
  }

  const prevMetaBySub = new Map<string, { room: string; faculty: string }>();
  for (const s of prevWeekly) {
    const k = s.subjectShort.trim().toUpperCase();
    const cur = prevMetaBySub.get(k);
    const cleanFac = sanitizeFacultyName(s.faculty);
    prevMetaBySub.set(k, {
      room: s.room || cur?.room || '',
      faculty: isBetterFacultyName(cleanFac, cur?.faculty)
        ? cleanFac
        : cur?.faculty || '',
    });
  }

  const enrichList = (list: PortalSnapshot['weeklyRoutine']) =>
    list.map((s) => {
      const prevMeta = prevMetaBySub.get(s.subjectShort.trim().toUpperCase());
      const cleanCur = sanitizeFacultyName(s.faculty);
      return {
        ...s,
        room: s.room || prevMeta?.room || '',
        faculty:
          prevMeta?.faculty && isBetterFacultyName(prevMeta.faculty, cleanCur)
            ? prevMeta.faculty
            : cleanCur,
      };
    });

  if (!preserveWeekly) {
    const freshByDay = new Map<number, PortalSnapshot['weeklyRoutine']>();
    for (const slot of freshWeekly) {
      const arr = freshByDay.get(slot.dayIndex) ?? [];
      arr.push(slot);
      freshByDay.set(slot.dayIndex, arr);
    }
    for (const [dayIdx, slots] of freshByDay.entries()) {
      if (slots.length > 0) {
        byDay.set(dayIdx, enrichList(slots));
      }
    }
  }

  const dailyByDay = new Map<number, PortalSnapshot['dailyRoutine']>();
  for (const slot of freshDaily) {
    const arr = dailyByDay.get(slot.dayIndex) ?? [];
    arr.push(slot);
    dailyByDay.set(slot.dayIndex, arr);
  }
  for (const [dayIdx, dSlots] of dailyByDay.entries()) {
    if (dSlots.length === 0) continue;
    const existing = byDay.get(dayIdx) ?? [];
    if (existing.length === 0) {
      byDay.set(dayIdx, enrichList(dSlots));
    } else {
      byDay.set(
        dayIdx,
        existing.map((slot) => {
          const dailyMatch = dSlots.find(
            (d) =>
              d.subjectShort.toUpperCase() === slot.subjectShort.toUpperCase() &&
              d.startMins === slot.startMins,
          );
          if (!dailyMatch) return slot;
          return {
            ...slot,
            room: dailyMatch.room || slot.room,
            faculty: isBetterFacultyName(dailyMatch.faculty, slot.faculty)
              ? sanitizeFacultyName(dailyMatch.faculty)
              : sanitizeFacultyName(slot.faculty),
          };
        }),
      );
    }
  }

  const out: PortalSnapshot['weeklyRoutine'] = [];
  for (const dayIdx of [1, 2, 3, 4, 5, 6, 0]) {
    const daySlots = byDay.get(dayIdx);
    if (daySlots?.length) {
      out.push(...[...daySlots].sort((a, b) => a.startMins - b.startMins));
    }
  }
  return out;
}

function mergeSnapshotWithPrevious(
  fresh: PortalSnapshot,
  prev: PortalSnapshot | null,
  status?: Partial<SyncModuleStatus>,
  prevSemesterStart?: string,
  persistedArchives?: PortalSnapshot['semesterArchives'],
): PortalSnapshot {
  const baseArchives = mergeSemesterArchives(
    persistedArchives,
    mergeSemesterArchives(prev?.semesterArchives, fresh.semesterArchives),
  );
  if (!prev) {
    return Object.keys(baseArchives).length > 0
      ? { ...fresh, semesterArchives: baseArchives }
      : fresh;
  }

  const rollover = detectSemesterRollover(prev, fresh);
  const nextArchives = rollover.shouldArchive
    ? mergeSemesterArchives(baseArchives, {
        [rollover.archiveKey]: buildArchiveFromSnapshot(
          prev,
          rollover.archiveKey,
          prevSemesterStart,
        ),
      })
    : baseArchives;

  const preserve = (key: keyof SyncModuleStatus, hasPrev: boolean) =>
    status?.[key] === false && hasPrev;

  const academic = preserve('academic', prev.academic.subjects.length > 0)
    ? prev.academic
    : {
        ...fresh.academic,
        assignments:
          status?.subjectDetails === false &&
          !fresh.academic.assignments?.length &&
          prev.academic.assignments?.length
            ? prev.academic.assignments
            : fresh.academic.assignments,
        syllabi:
          status?.subjectDetails === false &&
          !fresh.academic.syllabi?.length &&
          prev.academic.syllabi?.length
            ? prev.academic.syllabi
            : fresh.academic.syllabi,
      };

  const keepProfile = preserve('profile', Object.keys(prev.profile.academic).length > 0);
  const preserveWeekly = preserve('weeklyRoutine', prev.weeklyRoutine.length > 0);

  const weeklyRoutine = mergeRoutineByDay(
    prev.weeklyRoutine,
    fresh.weeklyRoutine,
    fresh.dailyRoutine,
    preserveWeekly,
  );
  const facultyBySubject = mergeFacultyMaps(
    prev.facultyBySubject,
    fresh.facultyBySubject,
    fresh.identity.name || prev.identity.name,
  );

  // Never discard previous semester MST marks, provisional final results, SPI/CPI, or past exams
  const mergedResults = mergeExamResultGroups(prev.results, fresh.results);
  const mergedFinalResults = mergeFinalResults(prev.finalResults, fresh.finalResults);
  const mergedSpiCpiHistory = mergeSpiCpiHistory(prev.spiCpiHistory, fresh.spiCpiHistory);
  const mergedExams = mergeExamDatesheets(prev.exams, fresh.exams);
  const mergedResultSemestersMap = new Map<string, string>();
  for (const s of [...(prev.resultSemesters ?? []), ...(fresh.resultSemesters ?? [])]) {
    const norm = normalizeSemesterLabel(s);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (!mergedResultSemestersMap.has(key)) mergedResultSemestersMap.set(key, norm);
  }
  const mergedResultSemesters = Array.from(mergedResultSemestersMap.values()).sort(
    (a, b) => getSemesterNumber(a) - getSemesterNumber(b),
  );

  // Avoid wiping valid live attendance on a transient same-semester glitch,
  // but allow a genuine semester rollover reset (previous semester is already archived above).
  const keepPrevAttendance =
    !rollover.semChanged &&
    (preserve('chartData', prev.chartData.subjects.length > 0) ||
      (prev.overallPortalPct > 0 && fresh.overallPortalPct === 0 && !rollover.shouldArchive));

  const nextDateLogs =
    rollover.semChanged && fresh.overallPortalPct === 0 && fresh.chartData.subjects.length === 0
      ? { ...fresh.dateLogs }
      : { ...prev.dateLogs, ...fresh.dateLogs };

  return {
    ...fresh,
    identity: {
      ...fresh.identity,
      name: fresh.identity.name || prev.identity.name,
      rollNo: fresh.identity.rollNo || prev.identity.rollNo,
      enrollmentNo: fresh.identity.enrollmentNo || prev.identity.enrollmentNo,
      program: fresh.identity.program || prev.identity.program,
      semester: keepProfile
        ? prev.identity.semester || fresh.identity.semester
        : fresh.identity.semester,
      session: keepProfile
        ? prev.identity.session || fresh.identity.session
        : fresh.identity.session,
      photoDataUrl: fresh.identity.photoDataUrl || prev.identity.photoDataUrl,
    },
    profile: keepProfile ? prev.profile : fresh.profile,
    overallPortalPct: keepPrevAttendance
      ? prev.overallPortalPct
      : fresh.overallPortalPct,
    chartData: keepPrevAttendance ? prev.chartData : fresh.chartData,
    weeklyRoutine,
    dailyRoutine: preserve('dailyRoutine', prev.dailyRoutine.length > 0)
      ? prev.dailyRoutine
      : fresh.dailyRoutine,
    fees: preserve('fees', prev.fees.length > 0) ? prev.fees : fresh.fees,
    results: mergedResults,
    exams: mergedExams,
    notices: preserve('notices', prev.notices.length > 0) ? prev.notices : fresh.notices,
    holidays: preserve('holidays', prev.holidays.length > 0) ? prev.holidays : fresh.holidays,
    academic,
    facultyBySubject,
    spiCpiHistory: mergedSpiCpiHistory.length > 0 ? mergedSpiCpiHistory : undefined,
    finalResults: mergedFinalResults.length > 0 ? mergedFinalResults : undefined,
    ...(mergedResultSemesters.length > 0
      ? { resultSemesters: mergedResultSemesters }
      : {}),
    ...(Object.keys(nextArchives).length > 0 ? { semesterArchives: nextArchives } : {}),
    dateLogs: nextDateLogs,
  };
}

async function fetchBatchChunkWithRetry(
  dates: string[],
): Promise<
  | { status: 401 }
  | { ok: true; logs: PortalSnapshot['dateLogs']; failedDates: string[] }
  | { ok: false }
> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 35000);
    try {
      const res = await fetch('/api/portal/attendance-batch', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dates }),
        signal: controller.signal,
      });
      if (res.status === 401) return { status: 401 };
      if (res.ok) {
        const payload = (await res.json()) as {
          logs?: PortalSnapshot['dateLogs'];
          failedDates?: string[];
        };
        return {
          ok: true,
          logs: payload.logs ?? {},
          failedDates: Array.isArray(payload.failedDates) ? payload.failedDates : [],
        };
      }
      if (res.status < 500) break;
    } catch {
      // Transient network error or timeout — retry once
    } finally {
      window.clearTimeout(timer);
    }
    if (attempt === 0) {
      await new Promise((r) => window.setTimeout(r, 650));
    }
  }
  return { ok: false };
}

interface UsePortalSyncArgs {
  snapshot: PortalSnapshot | null;
  setSnapshot: React.Dispatch<React.SetStateAction<PortalSnapshot | null>>;
  semesterStart: string;
  activePage: NavPage;
  triggerEntranceReplay: (page: NavPage) => void;
  onRequireLogin: () => void;
}

export function usePortalSync({
  snapshot,
  setSnapshot,
  semesterStart,
  activePage,
  triggerEntranceReplay,
  onRequireLogin,
}: UsePortalSyncArgs) {
  const [syncStage, setSyncStage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [lastSyncMode, setLastSyncMode] = useState<'quick' | 'full' | null>(null);
  const [syncBannerError, setSyncBannerError] = useState<string | null>(null);
  const [sessionExpiredBanner, setSessionExpiredBanner] = useState(false);
  const [verifyingPortal, setVerifyingPortal] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const syncInFlightRef = useRef(false);
  const snapshotRef = useRef<PortalSnapshot | null>(null);
  const activePageRef = useRef<NavPage>(activePage);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, durationMs = 2400) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setSyncToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setSyncToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setLastSyncMode(loadLastSyncMode());
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    snapshotRef.current = snapshot;
    activePageRef.current = activePage;
  }, [snapshot, activePage]);

  const syncWholePortal = useCallback(
    async (
      options: {
        mode?: 'quick' | 'full';
        forceRebuild?: boolean;
        onlyHistoryIfEmpty?: boolean;
        existingSnap?: PortalSnapshot;
        semesterStart?: string;
      } = {},
    ) => {
      if (syncInFlightRef.current) return;
      if ((options.existingSnap ?? snapshotRef.current)?.mode === 'demo') {
        showToast('Demo mode', 2000);
        return;
      }
      syncInFlightRef.current = true;

      const {
        mode = 'quick',
        forceRebuild = false,
        onlyHistoryIfEmpty = false,
        existingSnap,
        semesterStart: targetSemesterStart = semesterStart,
      } = options;

      setSyncBannerError(null);
      setSessionExpiredBanner(false);
      setSyncToast(null);
      setIsSyncing(true);
      setSyncStage('Logging in…');

      try {
        let baseSnap = existingSnap ?? snapshotRef.current;
        let moduleStatus: Partial<SyncModuleStatus> | undefined;

        const missingCoreData =
          !baseSnap ||
          (baseSnap.weeklyRoutine.length === 0 && baseSnap.academic.subjects.length === 0);
        const effectiveMode: 'quick' | 'full' =
          mode === 'full' || forceRebuild || missingCoreData ? 'full' : 'quick';

        if (!onlyHistoryIfEmpty || !baseSnap) {
          setSyncStage('Logging in…');
          setBatchProgress(null);

          const syncController = new AbortController();
          const syncTimeoutMs = effectiveMode === 'quick' ? 25000 : 58000;
          const syncTimer = window.setTimeout(() => syncController.abort(), syncTimeoutMs);
          let res: Response;
          const knownResultSemesters = Array.from(
            new Set(
              (baseSnap?.results ?? [])
                .map((r) => normalizeSemesterLabel(r.semester))
                .filter(Boolean),
            ),
          );
          const knownFinalSemesters = Array.from(
            new Set(
              (baseSnap?.finalResults ?? [])
                .map((r) => normalizeSemesterLabel(r.semester))
                .filter(Boolean),
            ),
          );

          try {
            res = await fetch('/api/portal/sync', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode: effectiveMode,
                ...(knownResultSemesters.length > 0 ? { knownResultSemesters } : {}),
                ...(knownFinalSemesters.length > 0 ? { knownFinalSemesters } : {}),
              }),
              signal: syncController.signal,
            });
          } catch (fetchErr) {
            if (fetchErr instanceof Error && fetchErr.name === 'AbortError') {
              throw new Error('Slow Internet Connection - tap Retry');
            }
            throw fetchErr;
          } finally {
            window.clearTimeout(syncTimer);
          }

          if (res.status === 401) {
            if (!baseSnap) {
              onRequireLogin();
            } else {
              setSessionExpiredBanner(true);
              setSyncBannerError('Session expired. Sign in again');
            }
            return;
          }
          const data = (await res.json()) as {
            snapshot?: PortalSnapshot;
            moduleStatus?: Partial<SyncModuleStatus>;
            error?: string;
          };
          if (!res.ok || !data.snapshot) {
            throw new Error(data.error || 'Portal sync failed.');
          }
          moduleStatus = data.moduleStatus;
          const prevBeforeMerge = baseSnap ?? null;
          const resolvedStudentId =
            data.snapshot.identity.studentId ||
            prevBeforeMerge?.identity.studentId ||
            '';
          const [sessionArchives, studentPersistentArchives] = await Promise.all([
            loadSemesterArchives(),
            resolvedStudentId
              ? loadPersistentSemesterArchives(resolvedStudentId)
              : Promise.resolve({}),
          ]);
          const persistedArchives = {
            ...studentPersistentArchives,
            ...sessionArchives,
          };
          const didRolloverReset = Boolean(
            prevBeforeMerge &&
              (() => {
                const r = detectSemesterRollover(prevBeforeMerge, data.snapshot);
                return (
                  r.semChanged &&
                  data.snapshot.overallPortalPct === 0 &&
                  data.snapshot.chartData.subjects.length === 0
                );
              })(),
          );
          baseSnap = mergeSnapshotWithPrevious(
            data.snapshot,
            prevBeforeMerge,
            moduleStatus,
            targetSemesterStart,
            persistedArchives,
          );
          if (baseSnap.semesterArchives) {
            await saveSemesterArchives(baseSnap.semesterArchives);
            if (resolvedStudentId) {
              await savePersistentSemesterArchives(
                resolvedStudentId,
                baseSnap.semesterArchives,
              );
            }
          }
          if (didRolloverReset) {
            await saveCachedDateLogs(baseSnap.dateLogs);
          }
          setSnapshot(baseSnap);
          await saveCachedSnapshot(baseSnap);
          setSyncStage('Syncing…');
          if (!onlyHistoryIfEmpty) {
            setLastSyncMode(effectiveMode);
            saveLastSyncMode(effectiveMode);
          }
          if (effectiveMode === 'full') {
            saveLastFullSyncAt(data.snapshot.syncedAt);
          }
        } else {
          setSyncStage('Syncing…');
        }

        const todayIso = toLocalIsoDate();
        const allDates = buildDateRangeIso(targetSemesterStart, todayIso);
        const cachedLogs = await loadCachedDateLogs();
        const existingLogs = { ...cachedLogs, ...baseSnap.dateLogs };

        const freshFromSync = new Set(Object.keys(baseSnap?.dateLogs ?? {}));
        const targetDates = (
          forceRebuild
            ? allDates
            : effectiveMode === 'quick'
              ? allDates
                  .filter((d) => !(d in existingLogs) && !freshFromSync.has(d))
                  .slice(-4)
              : allDates.filter((d) => !(d in existingLogs) && !freshFromSync.has(d))
        ).reverse();

        const accumulated: PortalSnapshot['dateLogs'] = { ...existingLogs };
        const failedDateSet = new Set<string>();
        let sessionDropped = false;

        const runChunks = async (datesToFetch: string[], trackProgress: boolean) => {
          let dirtySinceFlush = false;
          for (let i = 0; i < datesToFetch.length; i += BATCH_CHUNK_SIZE) {
            const chunk = datesToFetch.slice(i, i + BATCH_CHUNK_SIZE);
            const result = await fetchBatchChunkWithRetry(chunk);

            if ('status' in result) {
              if (dirtySinceFlush) {
                await saveCachedDateLogs(accumulated);
              }
              sessionDropped = true;
              setSessionExpiredBanner(true);
              setSyncBannerError('Session expired. Sign in again');
              return;
            }
            if (trackProgress) {
              setBatchProgress({
                done: Math.min(datesToFetch.length, i + chunk.length),
                total: datesToFetch.length,
              });
            }
            if (!result.ok) {
              for (const d of chunk) failedDateSet.add(d);
              continue;
            }

            for (const d of result.failedDates) {
              failedDateSet.add(d);
            }
            for (const d of Object.keys(result.logs)) {
              failedDateSet.delete(d);
            }

            if (Object.keys(result.logs).length > 0) {
              Object.assign(accumulated, result.logs);
              dirtySinceFlush = true;
              const chunkIndex = Math.floor(i / BATCH_CHUNK_SIZE);
              const isLastChunk = i + BATCH_CHUNK_SIZE >= datesToFetch.length;
              if (chunkIndex % 2 === 1 || isLastChunk) {
                dirtySinceFlush = false;
                await saveCachedDateLogs(accumulated);
                setSnapshot((prev) =>
                  prev ? { ...prev, dateLogs: { ...accumulated } } : prev,
                );
              }
            }
          }
          if (dirtySinceFlush) {
            await saveCachedDateLogs(accumulated);
          }
        };

        if (targetDates.length > 0) {
          const showHistoryBar = effectiveMode === 'full' || targetDates.length > 10;
          setSyncStage('Syncing…');
          if (showHistoryBar) {
            setBatchProgress({ done: 0, total: targetDates.length });
          }
          await runChunks(targetDates, showHistoryBar);

          if (!sessionDropped && failedDateSet.size > 0 && failedDateSet.size <= 20) {
            if (showHistoryBar) setSyncStage('Retrying…');
            await runChunks(Array.from(failedDateSet), false);
          }
        }

        await saveCachedDateLogs(accumulated);
        const completedSnap: PortalSnapshot = {
          ...baseSnap,
          dateLogs: accumulated,
        };
        setSnapshot(completedSnap);
        await saveCachedSnapshot(completedSnap);
        if (effectiveMode === 'full') {
          triggerEntranceReplay(activePageRef.current);
        }

        const remainingMissing = countMissingDates(accumulated, targetSemesterStart, todayIso);
        const hasPartialModules = moduleStatus
          ? effectiveMode === 'full'
            ? moduleStatus.chartData === false ||
              moduleStatus.dailyRoutine === false ||
              moduleStatus.weeklyRoutine === false ||
              moduleStatus.profile === false ||
              moduleStatus.academic === false
            : moduleStatus.chartData === false || moduleStatus.dailyRoutine === false
          : false;

        if (!sessionDropped && (failedDateSet.size > 0 || remainingMissing > 0 || hasPartialModules)) {
          setSyncBannerError('Slow Internet Connection - tap Retry');
        } else if (!sessionDropped) {
          showToast('Synced', 2600);
        }
      } catch (err) {
        setSyncBannerError(
          err instanceof Error ? err.message : 'Sync failed. Tap Retry.',
        );
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
        setSyncStage(null);
        setBatchProgress(null);
      }
    },
    [onRequireLogin, semesterStart, setSnapshot, showToast, triggerEntranceReplay],
  );

  const syncWholePortalRef = useRef(syncWholePortal);
  useEffect(() => {
    syncWholePortalRef.current = syncWholePortal;
  }, [syncWholePortal]);

  const fetchSingleDateLog = useCallback(
    async (dateIso: string) => {
      if (snapshot?.mode === 'demo') return;
      try {
        const res = await fetch('/api/portal/attendance-batch', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dates: [dateIso] }),
        });
        if (res.status === 401) {
          setSessionExpiredBanner(true);
          setSyncBannerError('Session expired. Sign in again');
          return;
        }
        if (!res.ok) return;
        const payload = (await res.json()) as {
          logs?: PortalSnapshot['dateLogs'];
          failedDates?: string[];
        };
        if (payload.logs && !payload.failedDates?.includes(dateIso) && dateIso in payload.logs) {
          setSnapshot((prev) => {
            if (!prev) return prev;
            const updatedLogs = { ...prev.dateLogs, ...payload.logs };
            void saveCachedDateLogs(updatedLogs);
            const next = { ...prev, dateLogs: updatedLogs };
            void saveCachedSnapshot(next);
            return next;
          });
        }
      } catch {
        // Ignore single-date failure silently
      }
    },
    [setSnapshot, snapshot?.mode],
  );

  const handleVerifyPortal = useCallback(async () => {
    if (snapshot?.mode === 'demo') {
      setVerifyMessage('Demo Preview — Sign in with your CGC ID.');
      return;
    }
    setVerifyingPortal(true);
    try {
      const res = await fetch('/api/portal/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.status === 401) {
        onRequireLogin();
        return;
      }
      const json = (await res.json()) as {
        verified?: boolean;
        checkedAt?: string;
        error?: string;
      };
      if (!res.ok || !json.verified) {
        throw new Error(json.error || 'Verification Failed');
      }
      setVerifyMessage(
        `Verified at ${new Date(json.checkedAt || Date.now()).toLocaleTimeString()}`,
      );
    } catch (err) {
      setVerifyMessage(
        err instanceof Error ? err.message : 'Could not Verify Session.',
      );
    } finally {
      setVerifyingPortal(false);
    }
  }, [onRequireLogin, snapshot?.mode]);

  const archiveCurrentSemester = useCallback(
    async (label?: string) => {
      const current = snapshotRef.current;
      if (!current) return;
      const studentId = current.identity.studentId || '';
      const semKey =
        normalizeSemesterLabel(label || current.identity.semester) ||
        current.identity.semester ||
        'Sem 1';
      const [existingArchives, persistentArchives] = await Promise.all([
        loadSemesterArchives(),
        studentId ? loadPersistentSemesterArchives(studentId) : Promise.resolve({}),
      ]);
      const record = buildArchiveFromSnapshot(current, semKey, semesterStart);
      const merged = mergeSemesterArchives(
        mergeSemesterArchives(
          { ...persistentArchives, ...existingArchives },
          current.semesterArchives,
        ),
        { [semKey]: record },
      );
      await saveSemesterArchives(merged);
      if (studentId) {
        await savePersistentSemesterArchives(studentId, merged);
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next = { ...prev, semesterArchives: merged };
        void saveCachedSnapshot(next);
        return next;
      });
      showToast(`Saved ${semKey}`, 2200);
    },
    [semesterStart, setSnapshot, showToast],
  );

  const deleteSemesterArchive = useCallback(
    async (semKey: string) => {
      const targetNorm = (normalizeSemesterLabel(semKey) || semKey).trim().toLowerCase();
      const current = snapshotRef.current;
      const studentId = current?.identity.studentId || '';
      const [existingArchives, persistentArchives] = await Promise.all([
        loadSemesterArchives(),
        studentId ? loadPersistentSemesterArchives(studentId) : Promise.resolve({}),
      ]);
      const combined = mergeSemesterArchives(
        { ...persistentArchives, ...existingArchives },
        current?.semesterArchives,
      );
      const nextArchives: typeof combined = {};
      let removedLabel = normalizeSemesterLabel(semKey) || semKey;
      for (const [k, rec] of Object.entries(combined)) {
        const kNorm = (normalizeSemesterLabel(rec.semester || k) || k).trim().toLowerCase();
        if (kNorm === targetNorm) {
          removedLabel = rec.semester || k;
          continue;
        }
        nextArchives[k] = rec;
      }
      await saveSemesterArchives(nextArchives);
      if (studentId) {
        await savePersistentSemesterArchives(studentId, nextArchives);
      }
      setSnapshot((prev) => {
        if (!prev) return prev;
        const next: PortalSnapshot = {
          ...prev,
          ...(Object.keys(nextArchives).length > 0
            ? { semesterArchives: nextArchives }
            : { semesterArchives: undefined }),
        };
        void saveCachedSnapshot(next);
        return next;
      });
      showToast(`Removed ${removedLabel}`, 2200);
    },
    [setSnapshot, showToast],
  );

  const clearSyncBanner = useCallback(() => {
    setSyncBannerError(null);
    setSessionExpiredBanner(false);
  }, []);

  return {
    syncStage,
    isSyncing,
    syncToast,
    syncBannerError,
    sessionExpiredBanner,
    verifyingPortal,
    verifyMessage,
    batchProgress,
    lastSyncMode,
    syncWholePortal,
    syncWholePortalRef,
    fetchSingleDateLog,
    handleVerifyPortal,
    archiveCurrentSemester,
    deleteSemesterArchive,
    clearSyncBanner,
  };
}
