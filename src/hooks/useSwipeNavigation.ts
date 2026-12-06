'use client';

import { useRef, useState, type PointerEvent, type TouchEvent } from 'react';
import type { NavPage } from '@/types/portal';

export type DockTabId = 'today' | 'attendance' | 'routine' | 'profile' | 'more';

export const DOCK_ORDER: DockTabId[] = ['today', 'attendance', 'routine', 'profile', 'more'];

export const MORE_SUBPAGES = new Set<NavPage>([
  'marks',
  'datesheet',
  'fees',
  'academic',
  'events',
  'settings',
]);

export function getDockIndex(page: NavPage): number {
  if (MORE_SUBPAGES.has(page) || page === 'more') return 4;
  const idx = DOCK_ORDER.indexOf(page as DockTabId);
  return idx >= 0 ? idx : 0;
}

interface UseSwipeNavigationArgs {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  onDockTap: (tabId: DockTabId) => void;
}

export function useSwipeNavigation({
  activePage,
  onNavigate,
  onDockTap,
}: UseSwipeNavigationArgs) {
  const [dockScrubHoverId, setDockScrubHoverId] = useState<DockTabId | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const dockBtnRefs = useRef<Partial<Record<DockTabId, HTMLButtonElement | null>>>({});
  const dockGestureRef = useRef<{
    pointerId: number;
    startX: number;
    moved: boolean;
    captured: boolean;
    hoverId: DockTabId | null;
  } | null>(null);
  const suppressDockClickRef = useRef(false);

  const swipeRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    blocked: boolean;
  } | null>(null);

  const onMainTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    if (window.matchMedia('(min-width: 768px)').matches) return;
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
  };

  const onMainTouchMove = (e: TouchEvent<HTMLElement>) => {
    if (!swipeRef.current || swipeRef.current.blocked || e.touches.length !== 1) return;
    const t = e.touches[0];
    swipeRef.current.lastX = t.clientX;
    swipeRef.current.lastY = t.clientY;
  };

  const onMainTouchEnd = () => {
    const st = swipeRef.current;
    swipeRef.current = null;
    if (!st || st.blocked) return;
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const dx = st.lastX - st.startX;
    const dy = st.lastY - st.startY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      const curIdx = getDockIndex(activePage);
      const targetIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
      const targetTab = DOCK_ORDER[targetIdx];
      if (targetTab) {
        onNavigate(targetTab);
      }
    }
  };

  const onDockPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dockGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      moved: false,
      captured: false,
      hoverId: null,
    };
  };

  const onDockPointerMove = (e: PointerEvent<HTMLDivElement>) => {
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
    if (!g.moved) return;

    let best: DockTabId | null = null;
    let bestDist = Infinity;
    for (const id of DOCK_ORDER) {
      const btn = dockBtnRefs.current[id];
      if (!btn) continue;
      const r = btn.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right) {
        best = id;
        bestDist = 0;
        break;
      }
      const center = (r.left + r.right) / 2;
      const d = Math.abs(e.clientX - center);
      if (d < bestDist) {
        bestDist = d;
        best = id;
      }
    }
    if (best && g.hoverId !== best) {
      g.hoverId = best;
      setDockScrubHoverId(best);
    }
  };

  const onDockPointerUp = (e: PointerEvent<HTMLDivElement>) => {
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
      onDockTap(g.hoverId);
    }
    setDockScrubHoverId(null);
  };

  const onDockPointerCancel = () => {
    dockGestureRef.current = null;
    setDockScrubHoverId(null);
  };

  return {
    dockScrubHoverId,
    dockRef,
    dockBtnRefs,
    suppressDockClickRef,
    onMainTouchStart,
    onMainTouchMove,
    onMainTouchEnd,
    onDockPointerDown,
    onDockPointerMove,
    onDockPointerUp,
    onDockPointerCancel,
  };
}
