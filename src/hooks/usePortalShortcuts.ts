'use client';

import { useEffect, useRef } from 'react';
import { DOCK_ORDER, getDockIndex, MORE_SUBPAGES } from '@/hooks/useSwipeNavigation';
import type { NavPage } from '@/types/portal';

const DESKTOP_WORKSPACE_PAGES: NavPage[] = [
  'today',
  'attendance',
  'routine',
  'marks',
  'datesheet',
  'academic',
  'fees',
  'events',
];

interface UsePortalShortcutsArgs {
  activePage: NavPage;
  paletteOpen: boolean;
  navigateTo: (page: NavPage) => void;
  toggleLightDark: () => void;
  onSyncFull: () => void;
  onToggleSidebar: () => void;
  onToggleCommandPalette: () => void;
}

export function usePortalShortcuts({
  activePage,
  paletteOpen,
  navigateTo,
  toggleLightDark,
  onSyncFull,
  onToggleSidebar,
  onToggleCommandPalette,
}: UsePortalShortcutsArgs) {
  const activePageRef = useRef<NavPage>(activePage);
  const paletteOpenRef = useRef<boolean>(paletteOpen);

  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);

  useEffect(() => {
    paletteOpenRef.current = paletteOpen;
  }, [paletteOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      // ⌘K / Ctrl+K toggles Command Palette on desktop when no other modal is open
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        if (!window.matchMedia('(min-width: 768px)').matches) return;
        const hasOpenDialog = Boolean(
          document.querySelector('[role="dialog"][aria-modal="true"]'),
        );
        if (hasOpenDialog && !paletteOpenRef.current) return;
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (!window.matchMedia('(min-width: 768px)').matches) return;

      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inInput) return;

      if (e.key >= '1' && e.key <= '8') {
        const page = DESKTOP_WORKSPACE_PAGES[Number(e.key) - 1];
        if (page) navigateTo(page);
      } else if (e.key === '9') {
        navigateTo('profile');
      } else if (e.key === '0') {
        navigateTo('settings');
      } else if (e.key === '[') {
        e.preventDefault();
        onToggleSidebar();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = getDockIndex(activePageRef.current);
        const prevTab = DOCK_ORDER[(cur - 1 + DOCK_ORDER.length) % DOCK_ORDER.length];
        if (prevTab) navigateTo(prevTab);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = getDockIndex(activePageRef.current);
        const nextTab = DOCK_ORDER[(cur + 1) % DOCK_ORDER.length];
        if (nextTab) navigateTo(nextTab);
      } else if (e.key.toLowerCase() === 't') {
        toggleLightDark();
      } else if (e.key.toLowerCase() === 'r') {
        onSyncFull();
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
  }, [
    toggleLightDark,
    navigateTo,
    onSyncFull,
    onToggleSidebar,
    onToggleCommandPalette,
  ]);
}
