'use client';

import type { MutableRefObject, PointerEvent, RefObject } from 'react';
import { LayoutGrid, type LucideIcon } from 'lucide-react';
import { NAV_PAGE_META } from '@/lib/nav-config';
import type { DockTabId } from '@/hooks/useSwipeNavigation';

const DOCK_TABS: { id: DockTabId; label: string; icon: LucideIcon }[] = [
  { id: 'today', label: NAV_PAGE_META.today.label, icon: NAV_PAGE_META.today.icon },
  {
    id: 'attendance',
    label: NAV_PAGE_META.attendance.dockLabel ?? NAV_PAGE_META.attendance.label,
    icon: NAV_PAGE_META.attendance.icon,
  },
  { id: 'routine', label: NAV_PAGE_META.routine.label, icon: NAV_PAGE_META.routine.icon },
  { id: 'profile', label: NAV_PAGE_META.profile.label, icon: NAV_PAGE_META.profile.icon },
  { id: 'more', label: 'More', icon: LayoutGrid },
];

interface FloatingDockProps {
  activeDockId: DockTabId;
  dockScrubHoverId: DockTabId | null;
  dockRef: RefObject<HTMLDivElement | null>;
  dockBtnRefs: MutableRefObject<Partial<Record<DockTabId, HTMLButtonElement | null>>>;
  suppressDockClickRef: MutableRefObject<boolean>;
  onDockTap: (id: DockTabId) => void;
  onDockPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
  onDockPointerMove: (e: PointerEvent<HTMLDivElement>) => void;
  onDockPointerUp: (e: PointerEvent<HTMLDivElement>) => void;
  onDockPointerCancel: () => void;
  className?: string;
}

export function FloatingDock({
  activeDockId,
  dockScrubHoverId,
  dockRef,
  dockBtnRefs,
  suppressDockClickRef,
  onDockTap,
  onDockPointerDown,
  onDockPointerMove,
  onDockPointerUp,
  onDockPointerCancel,
  className = '',
}: FloatingDockProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className={`fixed bottom-0 left-0 right-0 z-50 flex justify-center dock-safe-frame pointer-events-none ${className}`}
    >
      <div
        ref={dockRef}
        data-no-tab-swipe
        style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
        className="pointer-events-auto glass-dock w-full max-w-[330px] sm:max-w-[380px] px-1.5 sm:px-2 py-1.5 flex items-center justify-between gap-1 touch-none select-none"
        onPointerDown={onDockPointerDown}
        onPointerMove={onDockPointerMove}
        onPointerUp={onDockPointerUp}
        onPointerCancel={onDockPointerCancel}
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
                onDockTap(id);
              }}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={`dock-pill relative before:content-[''] before:absolute before:-inset-1.5 min-h-[44px] sm:min-h-[48px] rounded-full inline-flex items-center justify-center shrink-0 ${
                active
                  ? 'bg-[var(--brand-spine)] text-white px-3 sm:px-3.5 font-bold shadow-[0_6px_18px_-4px_rgba(240,138,56,0.55)]'
                  : previewing
                    ? 'bg-white/20 text-white px-3 sm:px-3.5 font-semibold'
                    : 'bg-transparent text-[#9CA3B4] hover:text-white px-2.5 sm:px-3 font-medium'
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
  );
}
