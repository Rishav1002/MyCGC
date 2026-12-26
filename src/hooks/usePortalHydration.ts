'use client';

import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { buildDateRangeIso, toLocalIsoDate } from '@/lib/attendance-math';
import { createDemoSnapshot } from '@/lib/demo-data';
import {
  loadCachedDateLogs,
  loadCachedFacultyMap,
  loadCachedSnapshot,
  loadPersistentSemesterArchives,
  loadSemesterArchives,
  loadSettings,
  mergeFacultyMaps,
} from '@/lib/storage';
import { mergeSemesterArchives } from '@/lib/semester-archive';
import type { NavPage, PortalSnapshot, UserSettings } from '@/types/portal';

interface SyncTriggerOptions {
  mode?: 'quick' | 'full';
  forceRebuild?: boolean;
  onlyHistoryIfEmpty?: boolean;
  existingSnap?: PortalSnapshot;
  semesterStart?: string;
}

interface UsePortalHydrationArgs {
  setSnapshot: Dispatch<SetStateAction<PortalSnapshot | null>>;
  setSettings: Dispatch<SetStateAction<UserSettings>>;
  setHydrated: Dispatch<SetStateAction<boolean>>;
  activePageRef: RefObject<NavPage>;
  syncEpochRef: RefObject<number>;
  triggerEntranceReplay: (page: NavPage) => void;
  syncWholePortalRef: RefObject<(options?: SyncTriggerOptions) => Promise<void>>;
  onRedirectLogin: () => void;
}

export function usePortalHydration({
  setSnapshot,
  setSettings,
  setHydrated,
  activePageRef,
  syncEpochRef,
  triggerEntranceReplay,
  syncWholePortalRef,
  onRedirectLogin,
}: UsePortalHydrationArgs) {
  const autoSyncedOnMountRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const savedSettings = loadSettings();
      let isDemo = false;
      try {
        const params = new URLSearchParams(window.location.search);
        isDemo =
          params.get('demo') === '1' ||
          sessionStorage.getItem('my_cgc_demo_mode') === '1';
      } catch {
        isDemo = false;
      }

      if (isDemo) {
        if (cancelled) return;
        try {
          sessionStorage.setItem('my_cgc_demo_mode', '1');
        } catch {
          // Ignore
        }
        setSettings(savedSettings);
        setSnapshot(createDemoSnapshot(savedSettings.semesterStart));
        setHydrated(true);
        triggerEntranceReplay(activePageRef.current);
        return;
      }

      const savedSnapshot = await loadCachedSnapshot();
      if (cancelled) return;
      setSettings(savedSettings);

      if (!savedSnapshot || savedSnapshot.mode !== 'live') {
        onRedirectLogin();
        return;
      }

      const initialSnap: PortalSnapshot = {
        ...savedSnapshot,
        facultyBySubject: mergeFacultyMaps(
          loadCachedFacultyMap(),
          savedSnapshot.facultyBySubject,
          savedSnapshot.identity.name,
        ),
      };
      setSnapshot(initialSnap);
      setHydrated(true);

      let justLoggedInFlag = false;
      try {
        justLoggedInFlag = sessionStorage.getItem('my_cgc_just_logged_in') === '1';
        if (justLoggedInFlag) {
          sessionStorage.removeItem('my_cgc_just_logged_in');
          triggerEntranceReplay(activePageRef.current);
        } else if (syncEpochRef.current === 0) {
          triggerEntranceReplay(activePageRef.current);
        }
      } catch {
        if (syncEpochRef.current === 0) {
          triggerEntranceReplay(activePageRef.current);
        }
      }

      // Hydrate large IndexedDB dateLogs & semester archives and trigger background refresh after first paint
      const [cachedLogs, savedArchives, studentPersistentArchives] = await Promise.all([
        loadCachedDateLogs(),
        loadSemesterArchives(),
        initialSnap.identity.studentId
          ? loadPersistentSemesterArchives(initialSnap.identity.studentId)
          : Promise.resolve({}),
      ]);
      if (cancelled) return;

      const mergedLogs = { ...initialSnap.dateLogs, ...cachedLogs };
      const mergedArchives = mergeSemesterArchives(
        { ...studentPersistentArchives, ...savedArchives },
        initialSnap.semesterArchives,
      );
      const activeSnap: PortalSnapshot = {
        ...initialSnap,
        dateLogs: mergedLogs,
        ...(Object.keys(mergedArchives).length > 0
          ? { semesterArchives: mergedArchives }
          : {}),
      };
      if (
        Object.keys(cachedLogs).length > 0 ||
        Object.keys(mergedArchives).length > 0
      ) {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                dateLogs: { ...prev.dateLogs, ...cachedLogs },
                ...(Object.keys(mergedArchives).length > 0
                  ? { semesterArchives: mergedArchives }
                  : {}),
              }
            : prev,
        );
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
  }, [
    activePageRef,
    onRedirectLogin,
    setHydrated,
    setSettings,
    setSnapshot,
    syncEpochRef,
    syncWholePortalRef,
    triggerEntranceReplay,
  ]);
}
