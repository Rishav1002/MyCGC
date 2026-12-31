'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import {
  computeExamStats,
  countMissingDates,
  deriveSubjectsAndTrend,
  getNextRoutineSlot,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import { formatProgramShort, formatSemester } from '@/lib/format';
import { NAV_PAGE_META } from '@/lib/nav-config';
import { clearAllLocalData, DEFAULT_SETTINGS, saveSettings } from '@/lib/storage';
import { applyDocumentTheme } from '@/lib/theme';
import { FloatingDock } from '@/components/FloatingDock';
import {
  DesktopSidebar,
  SIDEBAR_COLLAPSED_STORAGE_KEY,
} from '@/components/nav/DesktopSidebar';
import { DesktopTopBar } from '@/components/nav/DesktopTopBar';
import { NotificationsPopover } from '@/components/NotificationsPopover';
import { PortalHeader } from '@/components/PortalHeader';
import { DashboardSkeleton } from '@/components/Skeletons';
import { TodayView } from '@/components/TodayView';
import { usePortalHydration } from '@/hooks/usePortalHydration';
import { usePortalShortcuts } from '@/hooks/usePortalShortcuts';
import { usePortalSync } from '@/hooks/usePortalSync';
import {
  getDockIndex,
  MORE_SUBPAGES,
  useSwipeNavigation,
  type DockTabId,
} from '@/hooks/useSwipeNavigation';
import { pushNavTabToUrl, useUrlTabSync } from '@/hooks/useUrlTabSync';
import type { NavPage, PortalSnapshot, UserSettings } from '@/types/portal';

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
const CommandPaletteModal = dynamic(
  () =>
    import('@/components/nav/CommandPaletteModal').then(
      (m) => m.CommandPaletteModal,
    ),
  { ssr: false },
);
const TourModal = dynamic(
  () => import('@/components/TourModal').then((m) => m.TourModal),
  { ssr: false },
);
const LegalPrivacySheet = dynamic(
  () =>
    import('@/components/LegalPrivacySheet').then((m) => m.LegalPrivacySheet),
  { ssr: false },
);

function getNavPageTitle(page: NavPage): string {
  return page === 'more' ? 'More' : NAV_PAGE_META[page].label;
}

/**
 * Workspace Shell — Airy Light, Liquid Glass & Motion:
 * Composes top bar, notifications popover, active tab view, floating 5-tab pill dock, and modals.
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

  const [tourOpen, setTourOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifAcked, setNotifAcked] = useState(false);

  const notifPanelRef = useRef<HTMLDivElement | null>(null);
  const userExplicitSidebarChoiceRef = useRef<boolean | null>(null);
  const activePageRef = useRef<NavPage>('today');
  const logoutInFlightRef = useRef(false);

  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);

  const triggerEntranceReplay = useCallback((currentPage: NavPage) => {
    const nextEpoch = syncEpochRef.current + 1;
    syncEpochRef.current = nextEpoch;
    visitedSinceReplayRef.current = new Set([currentPage]);
    setTabAnimKeys((prev) => ({ ...prev, [currentPage]: nextEpoch }));
  }, []);

  const handleRequireLogin = useCallback(() => {
    router.push('/login?reauth=1');
  }, [router]);

  const handleRedirectLogin = useCallback(() => {
    router.replace('/login');
  }, [router]);

  const handleAdvanceSemesterStart = useCallback((nextStart: string) => {
    setSettings((prev) => {
      if (prev.semesterStart >= nextStart) return prev;
      const next = { ...prev, semesterStart: nextStart };
      saveSettings(next);
      return next;
    });
  }, []);

  const {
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
    clearSyncBanner,
    cancelSync,
  } = usePortalSync({
    snapshot,
    setSnapshot,
    semesterStart: settings.semesterStart,
    activePage,
    triggerEntranceReplay,
    onRequireLogin: handleRequireLogin,
    onAdvanceSemesterStart: handleAdvanceSemesterStart,
  });

  usePortalHydration({
    setSnapshot,
    setSettings,
    setHydrated,
    activePageRef,
    syncEpochRef,
    triggerEntranceReplay,
    syncWholePortalRef,
    onRedirectLogin: handleRedirectLogin,
  });

  const exitDemoMode = useCallback(() => {
    logoutInFlightRef.current = false;
    try {
      sessionStorage.removeItem('my_cgc_demo_mode');
    } catch {
      // Ignore
    }
    setSnapshot(null);
    router.replace('/login');
  }, [router]);

  const handleLogout = useCallback(async () => {
    if (logoutInFlightRef.current) return;
    if (snapshot?.mode === 'demo') {
      cancelSync();
      exitDemoMode();
      return;
    }
    logoutInFlightRef.current = true;
    cancelSync();
    try {
      await fetch('/api/portal/logout', {
        method: 'POST',
        credentials: 'same-origin',
      }).catch(() => null);
      await clearAllLocalData();
      setSnapshot(null);
      router.replace('/login');
    } catch {
      logoutInFlightRef.current = false;
    }
  }, [cancelSync, exitDemoMode, router, snapshot?.mode]);

  useEffect(() => {
    const expectedTitle = `My CGC - ${getNavPageTitle(activePage)}`;
    const syncTitle = () => {
      if (document.title !== expectedTitle) {
        document.title = expectedTitle;
      }
    };
    syncTitle();

    // Next.js Streaming Metadata / React 19 title reconciliation can reset <title>
    // after async dynamic chunks resolve on initial load.
    const observer = new MutationObserver(syncTitle);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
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

  const closeNotifications = useCallback(() => setNotifOpen(false), []);

  const toggleNotifications = useCallback(() => {
    setNotifOpen((prev) => {
      if (!prev) setNotifAcked(true);
      return !prev;
    });
  }, []);

  useEffect(() => {
    if (!notifOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notifOpen]);

  useEffect(() => {
    const mqSplit = window.matchMedia(
      '(min-width: 768px) and (max-width: 1179px)',
    );

    const readSavedCollapsed = () => {
      try {
        return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
      } catch {
        return false;
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      if (mqSplit.matches || readSavedCollapsed()) {
        setSidebarCollapsed(true);
      }
    });

    const onViewportChange = () => {
      if (userExplicitSidebarChoiceRef.current !== null) return;
      setSidebarCollapsed(mqSplit.matches ? true : readSavedCollapsed());
    };

    mqSplit.addEventListener('change', onViewportChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      mqSplit.removeEventListener('change', onViewportChange);
    };
  }, []);

  const toggleSidebarCollapse = useCallback(() => {
    const next = !sidebarCollapsed;
    userExplicitSidebarChoiceRef.current = next;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage access restriction
    }
  }, [sidebarCollapsed]);

  const applyTabChange = useCallback(
    (page: NavPage, pushHistory: boolean) => {
      setNotifOpen(false);
      if (page === activePageRef.current) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const prevIdx = getDockIndex(activePageRef.current);
      const nextIdx = getDockIndex(page);
      setTabAnimDir(nextIdx > prevIdx ? 'next' : nextIdx < prevIdx ? 'prev' : 'neutral');
      if (syncEpochRef.current > 0 && !visitedSinceReplayRef.current.has(page)) {
        visitedSinceReplayRef.current.add(page);
        const epoch = syncEpochRef.current;
        setTabAnimKeys((prev) => ({ ...prev, [page]: epoch }));
      }
      setActivePage(page);
      if (pushHistory) {
        pushNavTabToUrl(page);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const navigateTo = useCallback(
    (page: NavPage) => {
      setNotifOpen(false);
      applyTabChange(page, true);
    },
    [applyTabChange],
  );

  const handlePopStateTab = useCallback(
    (page: NavPage) => applyTabChange(page, false),
    [applyTabChange],
  );

  useUrlTabSync(handlePopStateTab);

  // Desktop (>= 768px) has 1-click sidebar links with no "More" drawer
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const guardMoreOnDesktop = () => {
      if (mq.matches && activePageRef.current === 'more') {
        applyTabChange('today', false);
        pushNavTabToUrl('today');
      }
    };
    guardMoreOnDesktop();
    mq.addEventListener('change', guardMoreOnDesktop);
    return () => mq.removeEventListener('change', guardMoreOnDesktop);
  }, [activePage, applyTabChange]);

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

  const swipe = useSwipeNavigation({
    activePage,
    onNavigate: navigateTo,
    onDockTap: handleDockTap,
  });

  const handleShortcutSyncFull = useCallback(() => {
    void syncWholePortal({ mode: 'full', forceRebuild: false });
  }, [syncWholePortal]);

  const handleToggleCommandPalette = useCallback(() => {
    setPaletteOpen((prev) => !prev);
  }, []);

  usePortalShortcuts({
    activePage,
    paletteOpen,
    navigateTo,
    toggleLightDark,
    onSyncFull: handleShortcutSyncFull,
    onToggleSidebar: toggleSidebarCollapse,
    onToggleCommandPalette: handleToggleCommandPalette,
  });

  const { subjects, trend, overallPresent, overallTotal } = useMemo(() => {
    if (!snapshot) {
      return { subjects: [], trend: [], overallPresent: 0, overallTotal: 0 };
    }
    const base = deriveSubjectsAndTrend(snapshot, settings.semesterStart);
    const sorted = [...base.subjects];
    if (settings.subjectSort === 'high-low') {
      sorted.sort((a, b) => b.portalPct - a.portalPct);
    } else {
      sorted.sort((a, b) => a.portalPct - b.portalPct);
    }
    return { ...base, subjects: sorted };
  }, [snapshot, settings.subjectSort, settings.semesterStart]);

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

  const { isLiveClass, nextExamDays } = useMemo(() => {
    if (!snapshot) {
      return { isLiveClass: false, nextExamDays: null as number | null };
    }
    const todayDayIdx = new Date().getDay();
    const todayRoutine = snapshot.weeklyRoutine.filter(
      (slot) => slot.dayIndex === todayDayIdx,
    );
    const { live } = getNextRoutineSlot(todayRoutine);
    const examStats = computeExamStats(snapshot.exams);
    return {
      isLiveClass: live !== null,
      nextExamDays: examStats.nextExam ? examStats.daysUntilNext : null,
    };
  }, [snapshot]);

  const { overallPct, eventsNoticesCount } = useMemo(() => {
    if (!snapshot) {
      return { overallPct: 0, eventsNoticesCount: 0 };
    }
    return {
      overallPct:
        overallTotal > 0
          ? (overallPresent / overallTotal) * 100
          : snapshot.overallPortalPct,
      eventsNoticesCount: snapshot.notices.length + snapshot.events.length,
    };
  }, [snapshot, overallPresent, overallTotal]);

  if (!hydrated || !snapshot) {
    return (
      <div className="min-h-dvh relative bg-[var(--bg-ground)] login-safe-frame px-4 sm:px-6">
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
          <div className="tab-pattern-overlay" />
        </div>
        <div className="relative z-10 max-w-[1200px] mx-auto py-4 sm:py-6">
          <DashboardSkeleton label="Checking Portal Session…" />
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
    <div className="min-h-dvh relative bg-[var(--bg-ground)] lg:flex lg:min-h-dvh">
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="tab-pattern-overlay" />
      </div>

      <DesktopSidebar
        activePage={activePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        onNavigate={navigateTo}
        snapshot={snapshot}
        overallPct={overallPct}
        attendanceGoal={settings.attendanceGoal}
        pendingFeesCount={pendingFees.length}
        eventsNoticesCount={eventsNoticesCount}
        isLiveClass={isLiveClass}
        nextExamDays={nextExamDays}
        initials={initials}
      />

      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <DesktopTopBar
          studentName={snapshot.identity.name}
          courseAndSem={courseAndSem}
          initials={initials}
          photoDataUrl={snapshot.identity.photoDataUrl}
          isDemo={snapshot.mode === 'demo'}
          theme={settings.theme}
          isSyncing={isSyncing}
          syncStage={syncStage}
          batchProgress={batchProgress}
          syncToast={syncToast}
          notifOpen={notifOpen}
          showUnreadDot={!notifAcked && unreadNotificationCount > 0}
          onOpenProfile={() => navigateTo('profile')}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onToggleNotifications={toggleNotifications}
          onQuickSync={() => void syncWholePortal({ mode: 'quick' })}
          onFullSync={() => void syncWholePortal({ mode: 'full', forceRebuild: true })}
          onToggleTheme={toggleLightDark}
        />

        <PortalHeader
          className="lg:hidden"
          studentName={snapshot.identity.name}
          courseAndSem={courseAndSem}
          initials={initials}
          photoDataUrl={snapshot.identity.photoDataUrl}
          theme={settings.theme}
          notifOpen={notifOpen}
          showUnreadDot={!notifAcked && unreadNotificationCount > 0}
          onOpenProfile={() => navigateTo('profile')}
          onToggleNotifications={toggleNotifications}
          onToggleTheme={toggleLightDark}
        />

        {notifOpen && (
          <NotificationsPopover
            open={notifOpen}
            panelRef={notifPanelRef}
            onClose={closeNotifications}
            onNavigate={navigateTo}
            unreadCount={unreadNotificationCount}
            pendingFees={pendingFees}
            belowGoalSubjects={belowGoalSubjects}
            attendanceGoal={settings.attendanceGoal}
            snapshot={snapshot}
          />
        )}

        {/* Main Scrollable Content */}
        <main
          className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 pt-5 pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8 space-y-5"
          onTouchStart={swipe.onMainTouchStart}
          onTouchMove={swipe.onMainTouchMove}
          onTouchEnd={swipe.onMainTouchEnd}
        >
        {snapshot.mode === 'demo' && (
          <div className="spine-card px-4 py-2.5 flex items-center justify-between gap-3 text-xs border border-[var(--brand-spine)]/35">
            <div className="inline-flex items-center gap-2 min-w-0">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--brand-spine)]" />
              <span className="font-semibold text-[var(--text-ink)] truncate">
                Demo Preview
              </span>
            </div>
            <button
              type="button"
              onClick={exitDemoMode}
              className="shrink-0 rounded-full bg-[var(--brand-spine)] px-3 py-1 text-[11px] font-bold text-[#101218] hover:opacity-90"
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
                  onClick={handleRequireLogin}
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
                onClick={clearSyncBanner}
                className="font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {isInsideMoreSubpage && (
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <button
              type="button"
              onClick={() => navigateTo('more')}
              className="spine-control inline-flex items-center gap-1.5 px-4 py-2 !rounded-full text-xs font-semibold text-[var(--text-ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
              Back to More
            </button>
            <span className="text-sm font-bold font-display text-[var(--text-ink)]">
              {getNavPageTitle(activePage)}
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
              onOpenLogin={() => router.push('/login?switch=1')}
              onLogout={() => void handleLogout()}
              isSyncing={isSyncing}
              syncStage={syncStage}
              batchProgress={batchProgress}
              lastSyncMode={lastSyncMode}
              syncToast={syncToast}
              onSyncNow={() => void syncWholePortal({ mode: 'quick', forceRebuild: false })}
              onFullSync={() => void syncWholePortal({ mode: 'full', forceRebuild: true })}
              verifyingPortal={verifyingPortal}
              verifyMessage={verifyMessage}
              onVerifyPortal={() => void handleVerifyPortal()}
              onOpenTour={() => setTourOpen(true)}
              onOpenPrivacy={() => setPrivacyOpen(true)}
              animateKey={tabAnimKeys[activePage]}
            />
          )}
        </div>
        </main>

        <div className="lg:hidden mobile-dock-backdrop" aria-hidden="true" />
        <FloatingDock
          className="lg:hidden"
          activeDockId={activeDockId}
          dockScrubHoverId={swipe.dockScrubHoverId}
          dockRef={swipe.dockRef}
          dockBtnRefs={swipe.dockBtnRefs}
          suppressDockClickRef={swipe.suppressDockClickRef}
          onDockTap={handleDockTap}
          onDockPointerDown={swipe.onDockPointerDown}
          onDockPointerMove={swipe.onDockPointerMove}
          onDockPointerUp={swipe.onDockPointerUp}
          onDockPointerCancel={swipe.onDockPointerCancel}
        />
      </div>

      {paletteOpen && (
        <CommandPaletteModal
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          snapshot={snapshot}
          subjects={subjects}
          onNavigate={navigateTo}
          onQuickSync={() =>
            void syncWholePortal({ mode: 'quick', forceRebuild: false })
          }
          onFullSync={() =>
            void syncWholePortal({ mode: 'full', forceRebuild: true })
          }
          onToggleTheme={toggleLightDark}
          onOpenTour={() => setTourOpen(true)}
          onOpenPrivacy={() => setPrivacyOpen(true)}
          onLogout={() => void handleLogout()}
        />
      )}

      {tourOpen && <TourModal open={tourOpen} onClose={() => setTourOpen(false)} />}
      {privacyOpen && (
        <LegalPrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      )}
    </div>
  );
}
