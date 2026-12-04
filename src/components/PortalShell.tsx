'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  ChevronRight,
  CalendarDays,
  ClipboardCheck,
  Home,
  LayoutGrid,
  Megaphone,
  Monitor,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import {
  buildDateRangeIso,
  countMissingDates,
  deriveSubjectsAndTrend,
  sanitizeFacultyName,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import {
  formatDateDdMmYyyy,
  formatFeeType,
  formatPct,
  formatProgramShort,
  formatSemester,
} from '@/lib/format';
import {
  clearAllLocalData,
  DEFAULT_SETTINGS,
  loadCachedDateLogs,
  loadCachedFacultyMap,
  loadCachedSnapshot,
  loadSealedSessionToken,
  loadSettings,
  mergeFacultyMaps,
  saveCachedDateLogs,
  saveCachedSnapshot,
  saveLastFullSyncAt,
  saveSettings,
} from '@/lib/storage';
import { applyDocumentTheme } from '@/lib/theme';
import { createDemoSnapshot } from '@/lib/demo-data';
import { LegalPrivacySheet } from '@/components/LegalPrivacySheet';
import { DashboardSkeleton } from '@/components/Skeletons';
import { TodayView } from '@/components/TodayView';
import { TourModal } from '@/components/TourModal';
import type { NavPage, PortalSnapshot, SyncModuleStatus, UserSettings } from '@/types/portal';

const AttendanceView = dynamic(
  () => import('@/components/AttendanceView').then((m) => m.AttendanceView),
  { loading: () => <DashboardSkeleton label="Loading attendance…" /> },
);
const RoutineView = dynamic(
  () => import('@/components/RoutineView').then((m) => m.RoutineView),
  { loading: () => <DashboardSkeleton label="Loading schedule…" /> },
);
const ExamsView = dynamic(
  () => import('@/components/ExamsView').then((m) => m.ExamsView),
  { loading: () => <DashboardSkeleton label="Loading exams…" /> },
);
const HubView = dynamic(
  () => import('@/components/HubView').then((m) => m.HubView),
  { loading: () => <DashboardSkeleton label="Loading hub…" /> },
);

type DockTabId = 'today' | 'attendance' | 'routine' | 'profile' | 'more';

const DOCK_TABS: { id: DockTabId; label: string; icon: typeof Home }[] = [
  { id: 'today', label: 'Today', icon: Home },
  { id: 'attendance', label: 'Attend', icon: ClipboardCheck },
  { id: 'routine', label: 'Log', icon: CalendarDays },
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'more', label: 'More', icon: LayoutGrid },
];

const DOCK_ORDER: DockTabId[] = ['today', 'attendance', 'routine', 'profile', 'more'];

const MORE_SUBPAGES = new Set<NavPage>([
  'marks',
  'datesheet',
  'fees',
  'academic',
  'events',
  'settings',
]);

const PAGE_TITLES: Record<NavPage, string> = {
  today: 'Today',
  attendance: 'Attendance',
  routine: 'Log',
  profile: 'Profile',
  more: 'More',
  marks: 'Results',
  datesheet: 'Up-Coming Exams',
  fees: 'Fees',
  academic: 'Academic',
  events: 'Events & Notices',
  settings: 'Settings',
};

const SUBPAGE_TITLES: Partial<Record<NavPage, string>> = {
  marks: 'Results',
  datesheet: 'Up-Coming Exams',
  fees: 'Fees',
  academic: 'Academic',
  events: 'Events & Notices',
  settings: 'Settings',
};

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

  // Build room/faculty lookup from prev so fresh slots never regress metadata
  const prevMetaBySub = new Map<string, { room: string; faculty: string }>();
  for (const s of prevWeekly) {
    const k = s.subjectShort.trim().toUpperCase();
    const cur = prevMetaBySub.get(k);
    const cleanFac = sanitizeFacultyName(s.faculty);
    prevMetaBySub.set(k, {
      room: s.room || cur?.room || '',
      faculty:
        cleanFac && cleanFac.length > (cur?.faculty.length ?? 0)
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
          prevMeta?.faculty && prevMeta.faculty.length > cleanCur.length
            ? prevMeta.faculty
            : cleanCur,
      };
    });

  // Only overwrite a weekday when fresh has >= 1 slot for that day (never wipe days to 0)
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

  // On Quick Sync (or when dailyRoutine has updates), backfill rooms/faculty into today's cached slots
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
            faculty:
              dailyMatch.faculty && dailyMatch.faculty.length > (slot.faculty?.length ?? 0)
                ? dailyMatch.faculty
                : slot.faculty,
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
): PortalSnapshot {
  if (!prev) return fresh;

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
    overallPortalPct:
      fresh.overallPortalPct > 0 ? fresh.overallPortalPct : prev.overallPortalPct,
    chartData: preserve('chartData', prev.chartData.subjects.length > 0)
      ? prev.chartData
      : fresh.chartData,
    weeklyRoutine,
    dailyRoutine: preserve('dailyRoutine', prev.dailyRoutine.length > 0)
      ? prev.dailyRoutine
      : fresh.dailyRoutine,
    fees: preserve('fees', prev.fees.length > 0) ? prev.fees : fresh.fees,
    results: preserve('results', prev.results.length > 0) ? prev.results : fresh.results,
    exams: preserve('exams', prev.exams.length > 0) ? prev.exams : fresh.exams,
    notices: preserve('notices', prev.notices.length > 0) ? prev.notices : fresh.notices,
    holidays: preserve('holidays', prev.holidays.length > 0) ? prev.holidays : fresh.holidays,
    academic,
    facultyBySubject,
    spiCpiHistory:
      fresh.spiCpiHistory && fresh.spiCpiHistory.length > 0
        ? fresh.spiCpiHistory
        : prev.spiCpiHistory,
    finalResults: preserve('finalResults', (prev.finalResults?.length ?? 0) > 0)
      ? prev.finalResults
      : fresh.finalResults,
    dateLogs: { ...prev.dateLogs, ...fresh.dateLogs },
  };
}

async function fetchBatchChunkWithRetry(
  dates: string[],
  headers: Record<string, string>,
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
        headers,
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

function getDockIndex(page: NavPage): number {
  if (MORE_SUBPAGES.has(page) || page === 'more') return 4;
  const idx = DOCK_ORDER.indexOf(page as DockTabId);
  return idx >= 0 ? idx : 0;
}

/**
 * Workspace Shell — Airy Light, Liquid Glass & Motion:
 * - Ambient orbs & subtle per-tab micro-pattern canvas
 * - Airy Light frosted glass top bar (Identity + Bell popover + Theme toggle)
 * - Floating smoked liquid-glass 5-tab pill dock with enlarged hit targets
 * - Mobile horizontal swipe navigation with directional GPU transitions
 */
export function PortalShell() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<PortalSnapshot | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState(false);

  const [activePage, setActivePage] = useState<NavPage>('today');
  const [tabAnimDir, setTabAnimDir] = useState<'next' | 'prev' | 'neutral'>('neutral');
  const [tabAnimKeys, setTabAnimKeys] = useState<Partial<Record<NavPage, number>>>({});
  const syncEpochRef = useRef(0);
  const visitedSinceReplayRef = useRef<Set<NavPage>>(new Set(['today']));

  const [dockScrubHoverId, setDockScrubHoverId] = useState<DockTabId | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const dockBtnRefs = useRef<Partial<Record<DockTabId, HTMLButtonElement | null>>>({});
  const dockGestureRef = useRef<{
    pointerId: number;
    startX: number;
    moved: boolean;
    captured: boolean;
    hoverId: DockTabId | null;
    rects: { id: DockTabId; left: number; right: number; center: number }[];
  } | null>(null);
  const suppressDockClickRef = useRef(false);

  const [tourOpen, setTourOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [notifMounted, setNotifMounted] = useState(false);
  const [notifClosing, setNotifClosing] = useState(false);
  const [notifAcked, setNotifAcked] = useState(false);

  const [syncStage, setSyncStage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [syncBannerError, setSyncBannerError] = useState<string | null>(null);
  const [sessionExpiredBanner, setSessionExpiredBanner] = useState(false);
  const [verifyingPortal, setVerifyingPortal] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const autoSyncedOnMountRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const snapshotRef = useRef<PortalSnapshot | null>(null);
  snapshotRef.current = snapshot;
  const notifRef = useRef<HTMLDivElement | null>(null);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);
  const notifTimerRef = useRef<number | null>(null);
  const swipeRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    blocked: boolean;
  } | null>(null);

  const triggerEntranceReplay = useCallback((currentPage: NavPage) => {
    const nextEpoch = syncEpochRef.current + 1;
    syncEpochRef.current = nextEpoch;
    visitedSinceReplayRef.current = new Set([currentPage]);
    setTabAnimKeys((prev) => ({ ...prev, [currentPage]: nextEpoch }));
  }, []);

  const activePageRef = useRef<NavPage>('today');
  activePageRef.current = activePage;

  const getPortalHeaders = useCallback(async () => {
    const token = await loadSealedSessionToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { 'x-portal-session': token } : {}),
    };
  }, []);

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
        setSyncToast('Demo mode');
        window.setTimeout(() => setSyncToast(null), 2000);
        return;
      }
      syncInFlightRef.current = true;

      const {
        mode = 'quick',
        forceRebuild = false,
        onlyHistoryIfEmpty = false,
        existingSnap,
        semesterStart = settings.semesterStart,
      } = options;

      setSyncBannerError(null);
      setSessionExpiredBanner(false);
      setSyncToast(null);
      setIsSyncing(true);

      try {
        const headers = await getPortalHeaders();
        let baseSnap = existingSnap ?? snapshotRef.current;
        let moduleStatus: Partial<SyncModuleStatus> | undefined;

        const missingCoreData =
          !baseSnap ||
          (baseSnap.weeklyRoutine.length === 0 && baseSnap.academic.subjects.length === 0);
        // Keep Sync Now fast (~2-4s) whenever cached data exists; full sync runs on fresh login,
        // empty cache, or explicit "Full Rebuild" in Settings.
        const effectiveMode: 'quick' | 'full' =
          mode === 'full' || forceRebuild || missingCoreData ? 'full' : 'quick';

        if (!onlyHistoryIfEmpty || !baseSnap) {
          if (effectiveMode === 'full') {
            setSyncStage('Syncing ERP portal…');
            setBatchProgress(null);
          }

          const syncController = new AbortController();
          const syncTimeoutMs = effectiveMode === 'quick' ? 25000 : 58000;
          const syncTimer = window.setTimeout(() => syncController.abort(), syncTimeoutMs);
          let res: Response;
          try {
            res = await fetch('/api/portal/sync', {
              method: 'POST',
              credentials: 'same-origin',
              headers,
              body: JSON.stringify({ mode: effectiveMode }),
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
              router.push('/login');
            } else {
              setSessionExpiredBanner(true);
              setSyncBannerError('Session expired. Sign in again to refresh live data.');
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
          baseSnap = mergeSnapshotWithPrevious(data.snapshot, baseSnap ?? null, moduleStatus);
          setSnapshot(baseSnap);
          await saveCachedSnapshot(baseSnap);
          if (effectiveMode === 'full') {
            saveLastFullSyncAt(data.snapshot.syncedAt);
          }
        }

        const todayIso = toLocalIsoDate();
        const allDates = buildDateRangeIso(semesterStart, todayIso);
        const cachedLogs = await loadCachedDateLogs();
        const existingLogs = { ...cachedLogs, ...baseSnap.dateLogs };

        // /api/portal/sync already returns fresh Today + Yesterday logs from Attendance.aspx.
        // Quick sync only calls attendance-batch for genuinely uncached past dates (up to 4 recent gaps),
        // eliminating a redundant second ERP login on normal Sync Now.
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
            const result = await fetchBatchChunkWithRetry(chunk, headers);

            if ('status' in result) {
              if (dirtySinceFlush) {
                await saveCachedDateLogs(accumulated);
              }
              sessionDropped = true;
              setSessionExpiredBanner(true);
              setSyncBannerError('Session expired. Sign in again to sync remaining lecture history.');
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
          if (showHistoryBar) {
            setSyncStage('Syncing lecture history…');
            setBatchProgress({ done: 0, total: targetDates.length });
          }
          await runChunks(targetDates, showHistoryBar);

          if (!sessionDropped && failedDateSet.size > 0 && failedDateSet.size <= 20) {
            if (showHistoryBar) setSyncStage('Retrying missed dates…');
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

        const remainingMissing = countMissingDates(accumulated, semesterStart, todayIso);
        const hasPartialModules = moduleStatus
          ? effectiveMode === 'full'
            ? moduleStatus.chartData === false ||
              moduleStatus.dailyRoutine === false ||
              moduleStatus.weeklyRoutine === false ||
              moduleStatus.profile === false ||
              moduleStatus.academic === false
            : moduleStatus.chartData === false ||
              moduleStatus.dailyRoutine === false
          : false;

        if (!sessionDropped && (failedDateSet.size > 0 || remainingMissing > 0 || hasPartialModules)) {
          setSyncBannerError('Slow Internet Connection - tap Retry');
        } else if (!sessionDropped) {
          setSyncToast('Synced');
          window.setTimeout(() => setSyncToast(null), 2600);
        }
      } catch (err) {
        setSyncBannerError(
          err instanceof Error
            ? err.message
            : 'Sync failed. Open More and retry.',
        );
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
        setSyncStage(null);
        setBatchProgress(null);
      }
    },
    [getPortalHeaders, router, settings.semesterStart, triggerEntranceReplay],
  );

  const syncWholePortalRef = useRef(syncWholePortal);
  syncWholePortalRef.current = syncWholePortal;

  const fetchSingleDateLog = useCallback(
    async (dateIso: string) => {
      if (snapshot?.mode === 'demo') return;
      try {
        const headers = await getPortalHeaders();
        const res = await fetch('/api/portal/attendance-batch', {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({ dates: [dateIso] }),
        });
        if (res.status === 401) {
          setSessionExpiredBanner(true);
          setSyncBannerError('Session expired. Sign in again to fetch this date.');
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
    [getPortalHeaders, snapshot?.mode],
  );

  const handleDownloadDocument = useCallback(
    async (url: string, fallbackTitle: string) => {
      if (snapshot?.mode === 'demo') {
        setSyncBannerError('Demo preview — sign in with your CGC ID to download attachments.');
        return;
      }
      try {
        const headers = await getPortalHeaders();
        const res = await fetch('/api/portal/download', {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({ url }),
        });
        if (res.status === 401) {
          setSessionExpiredBanner(true);
          setSyncBannerError('Session expired. Sign in again to download attachments.');
          return;
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
          setSyncBannerError(
            errJson?.error || 'Direct file download is unavailable for this ERP attachment.',
          );
          return;
        }
        const blob = await res.blob();
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        const disp = res.headers.get('content-disposition');
        const fnameMatch = disp?.match(/filename="([^"]+)"/);
        a.download =
          fnameMatch?.[1] || fallbackTitle.replace(/[^a-zA-Z0-9._-]+/g, '_');
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(dlUrl);
      } catch {
        setSyncBannerError('Unable to download file from CGC ERP.');
      }
    },
    [getPortalHeaders, snapshot?.mode],
  );

  const exitDemoMode = useCallback(() => {
    try {
      sessionStorage.removeItem('cgc_demo_mode');
    } catch {
      // Ignore
    }
    setSnapshot(null);
    router.replace('/login');
  }, [router]);

  const handleLogout = useCallback(async () => {
    if (snapshot?.mode === 'demo') {
      exitDemoMode();
      return;
    }
    await fetch('/api/portal/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => null);
    await clearAllLocalData();
    setSnapshot(null);
    router.replace('/login');
  }, [exitDemoMode, router, snapshot?.mode]);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      const savedSettings = loadSettings();
      let isDemo = false;
      try {
        const params = new URLSearchParams(window.location.search);
        isDemo =
          params.get('demo') === '1' ||
          sessionStorage.getItem('cgc_demo_mode') === '1';
      } catch {
        isDemo = false;
      }

      if (isDemo) {
        if (cancelled) return;
        try {
          sessionStorage.setItem('cgc_demo_mode', '1');
        } catch {
          // Ignore
        }
        setSettings(savedSettings);
        const demoSnap = createDemoSnapshot(savedSettings.semesterStart);
        setSnapshot(demoSnap);
        setHydrated(true);
        triggerEntranceReplay(activePageRef.current);
        return;
      }

      const [savedSnapshot, cachedLogs] = await Promise.all([
        loadCachedSnapshot(),
        loadCachedDateLogs(),
      ]);

      if (cancelled) return;
      setSettings(savedSettings);

      if (!savedSnapshot || savedSnapshot.mode !== 'live') {
        router.replace('/login');
        return;
      }

      const activeSnap: PortalSnapshot = {
        ...savedSnapshot,
        facultyBySubject: mergeFacultyMaps(
          loadCachedFacultyMap(),
          savedSnapshot.facultyBySubject,
          savedSnapshot.identity.name,
        ),
        dateLogs: { ...savedSnapshot.dateLogs, ...cachedLogs },
      };
      setSnapshot(activeSnap);
      setHydrated(true);

      let justLoggedInFlag = false;
      try {
        justLoggedInFlag = sessionStorage.getItem('cgc_mate_just_logged_in') === '1';
        if (justLoggedInFlag) {
          sessionStorage.removeItem('cgc_mate_just_logged_in');
          triggerEntranceReplay(activePageRef.current);
        } else if (syncEpochRef.current === 0) {
          triggerEntranceReplay(activePageRef.current);
        }
      } catch {
        if (syncEpochRef.current === 0) {
          triggerEntranceReplay(activePageRef.current);
        }
      }

      if (autoSyncedOnMountRef.current) return;

      const allSemesterDates = buildDateRangeIso(
        savedSettings.semesterStart,
        toLocalIsoDate(),
      );
      const missingDatesCount = allSemesterDates.filter(
        (d) => !(d in activeSnap.dateLogs),
      ).length;

      if (justLoggedInFlag) {
        autoSyncedOnMountRef.current = true;
        void syncWholePortalRef.current({
          mode: 'full',
          forceRebuild: true,
          onlyHistoryIfEmpty: true,
          existingSnap: activeSnap,
          semesterStart: savedSettings.semesterStart,
        });
      } else if (savedSettings.autoRefreshOnOpen) {
        autoSyncedOnMountRef.current = true;
        void syncWholePortalRef.current({
          mode: 'quick',
          forceRebuild: false,
          onlyHistoryIfEmpty: false,
          existingSnap: activeSnap,
          semesterStart: savedSettings.semesterStart,
        });
      } else if (missingDatesCount > 0) {
        autoSyncedOnMountRef.current = true;
        void syncWholePortalRef.current({
          mode: 'quick',
          forceRebuild: false,
          onlyHistoryIfEmpty: true,
          existingSnap: activeSnap,
          semesterStart: savedSettings.semesterStart,
        });
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    document.title = `My CGC - ${PAGE_TITLES[activePage] ?? 'Today'}`;
  }, [activePage]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const useDark =
        settings.theme === 'dark' || (settings.theme === 'auto' && mq.matches);
      setIsDarkTheme(useDark);
      applyDocumentTheme(useDark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const toggleLightDark = useCallback(() => {
    const order = ['auto', 'dark', 'light'] as const;
    const idx = order.indexOf(settings.theme);
    const nextMode = order[(idx + 1) % order.length] ?? 'auto';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };

    const commitTheme = () => {
      const mqDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const useDark = nextMode === 'dark' || (nextMode === 'auto' && mqDark);
      applyDocumentTheme(useDark);
      setIsDarkTheme(useDark);
      updateSettings({ theme: nextMode });
    };

    if (
      typeof doc.startViewTransition === 'function' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      doc.startViewTransition(commitTheme);
    } else {
      const root = document.documentElement;
      root.classList.add('theme-switching');
      commitTheme();
      window.setTimeout(() => root.classList.remove('theme-switching'), 220);
    }
  }, [settings.theme, updateSettings]);

  const closeNotifications = useCallback(() => {
    if (!notifMounted || notifClosing) return;
    setNotifClosing(true);
    if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
    notifTimerRef.current = window.setTimeout(() => {
      setNotifMounted(false);
      setNotifClosing(false);
    }, 130);
  }, [notifMounted, notifClosing]);

  const toggleNotifications = useCallback(() => {
    if (notifMounted && !notifClosing) {
      closeNotifications();
    } else {
      if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
      setNotifClosing(false);
      setNotifMounted(true);
      setNotifAcked(true);
    }
  }, [notifMounted, notifClosing, closeNotifications]);

  useEffect(() => {
    if (!notifMounted) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      const inBell = notifRef.current?.contains(target);
      const inPanel = notifPanelRef.current?.contains(target);
      if (!inBell && !inPanel) {
        closeNotifications();
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeNotifications();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [notifMounted, closeNotifications]);

  const navigateTo = useCallback(
    (page: NavPage) => {
      if (page === activePage) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        closeNotifications();
        return;
      }
      const prevIdx = getDockIndex(activePage);
      const nextIdx = getDockIndex(page);
      setTabAnimDir(nextIdx > prevIdx ? 'next' : nextIdx < prevIdx ? 'prev' : 'neutral');
      if (syncEpochRef.current > 0 && !visitedSinceReplayRef.current.has(page)) {
        visitedSinceReplayRef.current.add(page);
        const epoch = syncEpochRef.current;
        setTabAnimKeys((prev) => ({ ...prev, [page]: epoch }));
      }
      setActivePage(page);
      closeNotifications();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activePage, closeNotifications],
  );

  const handleDockTap = useCallback(
    (tabId: DockTabId) => {
      const currentDock = MORE_SUBPAGES.has(activePage)
        ? 'more'
        : (activePage as DockTabId);

      if (tabId === currentDock) {
        if (MORE_SUBPAGES.has(activePage) && tabId === 'more') {
          navigateTo('more');
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
      navigateTo(tabId);
    },
    [activePage, navigateTo],
  );

  const handleVerifyPortal = useCallback(async () => {
    if (snapshot?.mode === 'demo') {
      setVerifyMessage('Demo preview — sign in to verify a live ERP session.');
      return;
    }
    setVerifyingPortal(true);
    try {
      const headers = await getPortalHeaders();
      const res = await fetch('/api/portal/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({}),
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      const json = (await res.json()) as {
        verified?: boolean;
        checkedAt?: string;
        error?: string;
      };
      if (!res.ok || !json.verified) {
        throw new Error(json.error || 'Verification failed');
      }
      setVerifyMessage(
        `Verified at ${new Date(json.checkedAt || Date.now()).toLocaleTimeString()}`,
      );
    } catch (err) {
      setVerifyMessage(
        err instanceof Error ? err.message : 'Could not verify session.',
      );
    } finally {
      setVerifyingPortal(false);
    }
  }, [getPortalHeaders, router, snapshot?.mode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!window.matchMedia('(min-width: 1024px)').matches) return;

      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inInput) return;

      if (e.key >= '1' && e.key <= '5') {
        const page = DOCK_ORDER[Number(e.key) - 1];
        if (page) navigateTo(page);
      } else if (e.key === '[' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = getDockIndex(activePageRef.current);
        const prevTab = DOCK_ORDER[(cur - 1 + DOCK_ORDER.length) % DOCK_ORDER.length];
        if (prevTab) navigateTo(prevTab);
      } else if (e.key === ']' || e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = getDockIndex(activePageRef.current);
        const nextTab = DOCK_ORDER[(cur + 1) % DOCK_ORDER.length];
        if (nextTab) navigateTo(nextTab);
      } else if (e.key.toLowerCase() === 't') {
        toggleLightDark();
      } else if (e.key.toLowerCase() === 'r') {
        void syncWholePortal({ mode: 'full', forceRebuild: false });
      } else if (e.key.toLowerCase() === 's') {
        navigateTo('settings');
      } else if (e.key.toLowerCase() === 'm') {
        navigateTo('marks');
      } else if (e.key.toLowerCase() === 'e') {
        navigateTo('datesheet');
      } else if (e.key.toLowerCase() === 'a') {
        navigateTo('academic');
      } else if (e.key.toLowerCase() === 'f') {
        navigateTo('fees');
      } else if (e.key === 'Escape' && MORE_SUBPAGES.has(activePageRef.current)) {
        navigateTo('more');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleLightDark, navigateTo, syncWholePortal]);

  const { subjects, trend, overallPresent, overallTotal } = useMemo(() => {
    if (!snapshot) {
      return { subjects: [], trend: [], overallPresent: 0, overallTotal: 0 };
    }
    const base = deriveSubjectsAndTrend(snapshot);
    const sorted = [...base.subjects];
    if (settings.subjectSort === 'low-high') {
      sorted.sort((a, b) => a.portalPct - b.portalPct);
    } else if (settings.subjectSort === 'high-low') {
      sorted.sort((a, b) => b.portalPct - a.portalPct);
    } else {
      sorted.sort((a, b) => a.portalPct - b.portalPct);
    }
    return {
      ...base,
      subjects: sorted,
    };
  }, [snapshot, settings.subjectSort]);

  const logDaysCount = useMemo(() => {
    if (!snapshot) return 0;
    return Object.keys(snapshot.dateLogs).filter((d) =>
      (snapshot.dateLogs[d] ?? []).some(
        (l) => l.status === 'Present' || l.status === 'Absent',
      ),
    ).length;
  }, [snapshot]);

  const historyComplete = useMemo(() => {
    if (!snapshot || batchProgress !== null) return false;
    return (
      countMissingDates(
        snapshot.dateLogs,
        settings.semesterStart,
        toLocalIsoDate(),
      ) === 0 && overallTotal > 0
    );
  }, [snapshot, batchProgress, settings.semesterStart, overallTotal]);

  const belowGoalSubjects = useMemo(
    () =>
      subjects
        .filter((s) => s.portalPct < settings.attendanceGoal)
        .sort((a, b) => a.portalPct - b.portalPct),
    [subjects, settings.attendanceGoal],
  );

  const pendingFees = useMemo(
    () => (snapshot?.fees ?? []).filter((f) => f.status === 'pending'),
    [snapshot?.fees],
  );

  const unreadNotificationCount =
    belowGoalSubjects.length +
    pendingFees.length +
    (snapshot?.notices.slice(0, 3).length ?? 0) +
    (snapshot?.events.slice(0, 3).length ?? 0);

  if (!hydrated || !snapshot) {
    return (
      <div className="min-h-dvh relative bg-[var(--bg-ground)] login-safe-frame px-4 sm:px-6">
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
          <div className="tab-pattern-overlay" />
        </div>
        <div className="relative z-10 max-w-[1200px] mx-auto py-4 sm:py-6">
          <DashboardSkeleton label="Checking portal session…" />
        </div>
      </div>
    );
  }

  const initials = snapshot.identity.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const courseAndSem = [
    formatProgramShort(snapshot.identity.program),
    formatSemester(snapshot.identity.semester),
  ]
    .filter(Boolean)
    .join(' · ');

  const activeDockId: DockTabId = MORE_SUBPAGES.has(activePage)
    ? 'more'
    : (activePage as DockTabId);

  const isInsideMoreSubpage = MORE_SUBPAGES.has(activePage);
  const animClass =
    tabAnimDir === 'next'
      ? 'tab-enter-next'
      : tabAnimDir === 'prev'
        ? 'tab-enter-prev'
        : 'tab-enter';

  return (
    <div className="min-h-dvh relative bg-[var(--bg-ground)]">
      {/* Uniform Minimal Dotted-Square Pattern (No ambient color orbs) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="tab-pattern-overlay" />
      </div>

      {/* Airy Light Frosted Liquid-Glass Top Bar (Safe-area aware for iOS Dynamic Island / Notch) */}
      <header className="glass-topbar sticky top-0 z-40 pwa-safe-top pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateTo('profile')}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <div className="relative shrink-0">
              <div className="h-10 w-10 rounded-full border border-[var(--border-rule)] bg-[var(--bg-inset)] overflow-hidden flex items-center justify-center text-xs font-bold text-[var(--text-ink)] shadow-sm">
                {snapshot.identity.photoDataUrl ? (
                  <img
                    src={snapshot.identity.photoDataUrl}
                    alt={snapshot.identity.name}
                    className="h-full w-full object-cover object-top"
                  />
                ) : (
                  initials || 'ST'
                )}
              </div>
              <span
                aria-hidden="true"
                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--status-safe-fill)] ring-2 ring-[var(--bg-paper-solid)]"
              />
            </div>

            <div className="min-w-0">
              <div className="truncate text-sm sm:text-[15px] font-bold text-[var(--text-ink)] leading-tight group-hover:text-[var(--brand-spine)] transition-colors">
                {snapshot.identity.name}
              </div>
              <div className="truncate text-xs font-medium text-[var(--text-mute)] tnum mt-0.5">
                {courseAndSem}
              </div>
            </div>
          </button>

          {/* Right: Circular Liquid-Glass Bell + Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0" ref={notifRef}>
            <div className="relative">
              <button
                type="button"
                onClick={toggleNotifications}
                aria-label="Notifications"
                aria-expanded={notifMounted && !notifClosing}
                className="spine-control h-10 w-10 !rounded-full flex items-center justify-center text-[var(--text-ink)] relative"
              >
                <Bell className="h-[18px] w-[18px]" />
                {!notifAcked && unreadNotificationCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2.5 h-2 w-2 rounded-full bg-[var(--brand-spine)] ring-2 ring-[var(--bg-paper-solid)]"
                  />
                )}
              </button>
            </div>



            <button
              type="button"
              onClick={toggleLightDark}
              title={`Theme: ${settings.theme === 'auto' ? 'System' : settings.theme}`}
              aria-label={`Theme: ${settings.theme === 'auto' ? 'System' : settings.theme}`}
              className="spine-control h-10 w-10 !rounded-full flex items-center justify-center text-[var(--text-ink)]"
            >
              {settings.theme === 'auto' ? (
                <Monitor className="h-[18px] w-[18px]" />
              ) : settings.theme === 'dark' ? (
                <Moon className="h-[18px] w-[18px]" />
              ) : (
                <Sun className="h-[18px] w-[18px] text-[var(--brand-spine)]" />
              )}
            </button>
          </div>
        </div>
      </header>

            {/* Scrim — closes pop-up on tap outside, sits behind the panel */}
            {notifMounted && (
              <div
                aria-hidden="true"
                className="fixed inset-0 z-[60] bg-black/35 backdrop-blur-[2px]"
                onClick={closeNotifications}
              />
            )}

            {/* Fixed Liquid-Glass Notification Panel */}
            {notifMounted && (
              <div
                ref={notifPanelRef}
                role="dialog"
                aria-label="Notifications"
                className={`fixed inset-x-3 top-[74px] z-[70] sm:inset-x-auto sm:left-auto sm:right-6 sm:w-[360px]
                  rounded-[26px] p-4 space-y-3
                  backdrop-blur-2xl bg-[var(--bg-paper)]/90
                  border border-[var(--border-rule)] shadow-2xl
                  origin-top-right max-h-[calc(100dvh-100px)] overflow-y-auto
                  ${notifClosing ? 'popover-exit' : 'popover-enter'}`}
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text-ink)]">Activity</span>
                    {unreadNotificationCount > 0 && (
                      <span className="rounded-full px-2 py-0.5 text-[11px] font-bold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                        {unreadNotificationCount}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={closeNotifications}
                    aria-label="Close notifications"
                    className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-inset)] transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Fee Alert Tile */}
                {pendingFees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { navigateTo('fees'); closeNotifications(); }}
                    className="w-full rounded-2xl p-3 flex items-center gap-3 text-left transition-opacity hover:opacity-80"
                    style={{
                      background: 'color-mix(in srgb, var(--status-warn-bg) 60%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--status-warn) 25%, transparent)',
                    }}
                  >
                    <span
                      className="shrink-0 h-9 w-9 rounded-xl flex items-center justify-center"
                      style={{ background: 'color-mix(in srgb, var(--status-warn) 20%, transparent)' }}
                    >
                      <AlertTriangle className="h-[18px] w-[18px]" style={{ color: 'var(--status-warn)' }} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--text-ink)] truncate">
                        ₹{pendingFees.reduce((s, f) => s + f.amount, 0).toLocaleString('en-IN')} fee due
                      </div>
                      <div className="text-[11px] text-[var(--text-mute)] truncate mt-0.5">
                        {pendingFees.map((f) => formatFeeType(f.feeType)).join(', ')}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" />
                  </button>
                )}

                {/* Below-Goal Attendance Alerts */}
                {belowGoalSubjects.length > 0 && pendingFees.length === 0 && (
                  <button
                    type="button"
                    onClick={() => { navigateTo('attendance'); closeNotifications(); }}
                    className="w-full rounded-2xl p-3 flex items-center gap-3 text-left transition-opacity hover:opacity-80"
                    style={{
                      background: 'color-mix(in srgb, var(--status-risk-bg) 60%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--status-risk) 25%, transparent)',
                    }}
                  >
                    <span
                      className="shrink-0 h-9 w-9 rounded-xl flex items-center justify-center"
                      style={{ background: 'color-mix(in srgb, var(--status-risk) 20%, transparent)' }}
                    >
                      <AlertTriangle className="h-4.5 w-4.5" style={{ color: 'var(--status-risk)' }} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--text-ink)] truncate">
                        {belowGoalSubjects.length} subject{belowGoalSubjects.length > 1 ? 's' : ''} below {settings.attendanceGoal}%
                      </div>
                      <div className="text-[11px] text-[var(--text-mute)] truncate mt-0.5">
                        {belowGoalSubjects.slice(0, 3).map((s) => `${s.shortCode} ${formatPct(s.portalPct)}%`).join(', ')}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" />
                  </button>
                )}

                {/* Events & Notices List */}
                {(snapshot.events.length > 0 || snapshot.notices.length > 0) && (
                  <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                    {snapshot.events.slice(0, 2).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => { navigateTo('events'); closeNotifications(); }}
                        className="w-full rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-2.5 flex items-start gap-2.5 text-left hover:bg-[var(--bg-inset-hover)] transition-colors"
                      >
                        <span className="shrink-0 h-7 w-7 rounded-lg bg-[var(--brand-soft)] flex items-center justify-center">
                          <Megaphone className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[var(--text-ink)] truncate">
                            {ev.title}
                          </div>
                          <div className="tnum text-[11px] text-[var(--text-mute)] mt-0.5">
                            {formatDateDdMmYyyy(ev.fromDate)} · {ev.category}
                          </div>
                        </div>
                      </button>
                    ))}

                    {snapshot.notices.slice(0, 2).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => { navigateTo('events'); closeNotifications(); }}
                        className="w-full rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-2.5 flex items-start gap-2.5 text-left hover:bg-[var(--bg-inset-hover)] transition-colors"
                      >
                        <span className="shrink-0 h-7 w-7 rounded-lg bg-[var(--bg-paper)] border border-[var(--border-subtle)] flex items-center justify-center">
                          <Bell className="h-3.5 w-3.5 text-[var(--text-mute)]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-[var(--text-ink)] truncate">
                            {n.title}
                          </div>
                          <div className="tnum text-[11px] text-[var(--text-mute)] mt-0.5">
                            {formatDateDdMmYyyy(n.date)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Footer */}
                <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)] text-xs">
                  <span className="text-[var(--text-mute)]">
                    {unreadNotificationCount === 0 ? 'All caught up' : `${unreadNotificationCount} item${unreadNotificationCount > 1 ? 's' : ''}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => { navigateTo('events'); closeNotifications(); }}
                    className="font-semibold text-[var(--brand-spine)] hover:underline"
                  >
                    View all events →
                  </button>
                </div>
              </div>
            )}

      {/* Main Scrollable Content (Swipeable Across Mobile Tabs) */}
      <main
        className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] space-y-5"
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          const target = e.target as HTMLElement | null;
          const blocked = Boolean(
            target?.closest('[data-no-tab-swipe], input, textarea, select'),
          );
          const t = e.touches[0];
          swipeRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            lastX: t.clientX,
            lastY: t.clientY,
            blocked,
          };
        }}
        onTouchMove={(e) => {
          if (!swipeRef.current || swipeRef.current.blocked || e.touches.length !== 1) return;
          const t = e.touches[0];
          swipeRef.current.lastX = t.clientX;
          swipeRef.current.lastY = t.clientY;
        }}
        onTouchEnd={() => {
          const st = swipeRef.current;
          swipeRef.current = null;
          if (!st || st.blocked) return;
          const dx = st.lastX - st.startX;
          const dy = st.lastY - st.startY;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            const curIdx = getDockIndex(activePage);
            const targetIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
            const targetTab = DOCK_ORDER[targetIdx];
            if (targetTab) {
              navigateTo(targetTab);
            }
          }
        }}
      >
        {snapshot.mode === 'demo' && (
          <div className="spine-card px-4 py-2.5 flex items-center justify-between gap-3 text-xs border border-[var(--brand-spine)]/35">
            <div className="inline-flex items-center gap-2 min-w-0">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--brand-spine)]" />
              <span className="font-semibold text-[var(--text-ink)] truncate">
                Demo Preview · Sample student data
              </span>
            </div>
            <button
              type="button"
              onClick={exitDemoMode}
              className="shrink-0 rounded-full bg-[var(--brand-spine)] px-3 py-1 text-[11px] font-bold text-white hover:opacity-90"
            >
              Sign in
            </button>
          </div>
        )}

        {syncBannerError && (
          <div
            className="spine-card px-4 py-3 text-xs font-medium flex flex-wrap items-center justify-between gap-2"
            style={{
              color: 'var(--status-risk)',
              backgroundColor: 'var(--status-risk-bg)',
              borderColor: 'var(--status-risk)',
            }}
          >
            <span className="min-w-0 flex-1">{syncBannerError}</span>
            <div className="flex items-center gap-3 shrink-0">
              {sessionExpiredBanner ? (
                <button
                  type="button"
                  onClick={() => router.push('/login')}
                  className="font-bold underline"
                >
                  Sign in
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void syncWholePortal({ mode: 'full', forceRebuild: false })}
                  className="font-bold underline"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSyncBannerError(null);
                  setSessionExpiredBanner(false);
                }}
                className="font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {syncStage && (
          <div className="spine-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-[var(--text-ink)]">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--brand-spine)]" />
              <span>{syncStage}</span>
            </div>
            {batchProgress && batchProgress.total > 0 && (
              <div className="flex items-center gap-2.5">
                <div className="w-24 h-1.5 rounded-full bg-[var(--bg-inset)] overflow-hidden">
                  <div
                    className="bar-fill h-full bg-[var(--brand-spine)]"
                    style={{
                      transform: `scaleX(${Math.max(0.05, batchProgress.done / batchProgress.total)})`,
                    }}
                  />
                </div>
                <span className="tnum text-[11px] font-semibold text-[var(--text-mute)]">
                  {batchProgress.done}/{batchProgress.total}d
                </span>
              </div>
            )}
          </div>
        )}

        {isInsideMoreSubpage && (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigateTo('more')}
              className="spine-control inline-flex items-center gap-1.5 px-4 py-2 !rounded-full text-xs font-semibold text-[var(--text-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
              Back to More
            </button>
            <span className="text-sm font-bold font-display text-[var(--text-ink)]">
              {SUBPAGE_TITLES[activePage]}
            </span>
          </div>
        )}

        <div key={activePage} className={animClass}>
          {activePage === 'today' && (
            <TodayView
              snapshot={snapshot}
              subjects={subjects}
              overallPresent={overallPresent}
              overallTotal={overallTotal}
              logDaysCount={logDaysCount}
              historyComplete={historyComplete}
              settings={settings}
              animateKey={tabAnimKeys.today}
              onNavigate={navigateTo}
              onDismissFeeAlert={() => updateSettings({ showFeeAlert: false })}
            />
          )}

          {activePage === 'attendance' && (
            <AttendanceView
              snapshot={snapshot}
              subjects={subjects}
              trend={trend}
              overallPresent={overallPresent}
              overallTotal={overallTotal}
              historyComplete={historyComplete}
              goalPct={settings.attendanceGoal}
              semesterStart={settings.semesterStart}
              isDark={isDarkTheme}
              animateKey={tabAnimKeys.attendance}
            />
          )}

          {activePage === 'routine' && (
            <RoutineView
              snapshot={snapshot}
              subjects={subjects}
              overallPresent={overallPresent}
              overallTotal={overallTotal}
              attendanceGoal={settings.attendanceGoal}
              onFetchSingleDate={fetchSingleDateLog}
            />
          )}

          {(activePage === 'marks' || activePage === 'datesheet') && (
            <ExamsView
              snapshot={snapshot}
              section={activePage}
              animateKey={tabAnimKeys[activePage]}
            />
          )}

          {(activePage === 'more' ||
            activePage === 'fees' ||
            activePage === 'academic' ||
            activePage === 'events' ||
            activePage === 'profile' ||
            activePage === 'settings') && (
            <HubView
              snapshot={snapshot}
              section={activePage}
              settings={settings}
              onUpdateSettings={updateSettings}
              onSelectSection={navigateTo}
              onOpenLogin={() => router.push('/login')}
              onLogout={() => void handleLogout()}
              isSyncing={isSyncing}
              syncToast={syncToast}
              onSyncNow={() => void syncWholePortal({ mode: 'quick', forceRebuild: false })}
              onFullSync={() => void syncWholePortal({ mode: 'full', forceRebuild: true })}
              verifyingPortal={verifyingPortal}
              verifyMessage={verifyMessage}
              onVerifyPortal={() => void handleVerifyPortal()}
              onDownloadDocument={(url, title) =>
                void handleDownloadDocument(url, title)
              }
              onOpenTour={() => setTourOpen(true)}
              onOpenPrivacy={() => setPrivacyOpen(true)}
            />
          )}
        </div>
      </main>

      {/* Floating Smoked Liquid-Glass 5-Tab Pill Dock (Tap or Touch Slide-Across Selection) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-50 flex justify-center px-3 pb-[max(14px,env(safe-area-inset-bottom))] pointer-events-none"
      >
        <div
          ref={dockRef}
          data-no-tab-swipe
          style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
          className="pointer-events-auto glass-dock px-2 py-1.5 flex items-center gap-1 max-w-full touch-none select-none"
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            const rects: { id: DockTabId; left: number; right: number; center: number }[] = [];
            for (const { id } of DOCK_TABS) {
              const btn = dockBtnRefs.current[id];
              if (!btn) continue;
              const r = btn.getBoundingClientRect();
              rects.push({ id, left: r.left, right: r.right, center: (r.left + r.right) / 2 });
            }
            dockGestureRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              moved: false,
              captured: false,
              hoverId: null,
              rects,
            };
          }}
          onPointerMove={(e) => {
            const g = dockGestureRef.current;
            if (!g || g.pointerId !== e.pointerId) return;
            if (!g.moved && Math.abs(e.clientX - g.startX) >= 6) {
              g.moved = true;
              if (!g.captured && dockRef.current) {
                try {
                  dockRef.current.setPointerCapture(e.pointerId);
                  g.captured = true;
                } catch {
                  // Ignore unsupported capture
                }
              }
            }
            if (!g.moved || g.rects.length === 0) return;

            let best = g.rects[0].id;
            let bestDist = Infinity;
            for (const r of g.rects) {
              if (e.clientX >= r.left && e.clientX <= r.right) {
                best = r.id;
                bestDist = 0;
                break;
              }
              const d = Math.abs(e.clientX - r.center);
              if (d < bestDist) {
                bestDist = d;
                best = r.id;
              }
            }
            if (g.hoverId !== best) {
              g.hoverId = best;
              setDockScrubHoverId(best);
            }
          }}
          onPointerUp={(e) => {
            const g = dockGestureRef.current;
            dockGestureRef.current = null;
            if (g && g.captured && dockRef.current) {
              try {
                dockRef.current.releasePointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
            }
            if (g?.moved && g.hoverId) {
              suppressDockClickRef.current = true;
              window.setTimeout(() => {
                suppressDockClickRef.current = false;
              }, 80);
              handleDockTap(g.hoverId);
            }
            setDockScrubHoverId(null);
          }}
          onPointerCancel={() => {
            dockGestureRef.current = null;
            setDockScrubHoverId(null);
          }}
        >
          {DOCK_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeDockId === id;
            const previewing = dockScrubHoverId === id && !active;
            return (
              <button
                key={id}
                ref={(el) => {
                  dockBtnRefs.current[id] = el;
                }}
                type="button"
                data-active={active}
                data-preview={previewing ? 'true' : undefined}
                onClick={() => {
                  if (suppressDockClickRef.current) return;
                  handleDockTap(id);
                }}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                className={`dock-pill relative before:content-[''] before:absolute before:-inset-1.5 min-h-[50px] rounded-full inline-flex items-center justify-center ${
                  active
                    ? 'bg-[var(--brand-spine)] text-white px-4 font-bold shadow-[0_6px_18px_-4px_rgba(240,138,56,0.55)]'
                    : previewing
                      ? 'bg-white/20 text-white px-4 font-semibold'
                      : 'bg-transparent text-[#9CA3B4] hover:text-white px-3.5 font-medium'
                }`}
              >
                <span className="dock-pill-grid">
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className="dock-pill-label text-xs">{label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <TourModal open={tourOpen} onClose={() => setTourOpen(false)} />
      <LegalPrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
