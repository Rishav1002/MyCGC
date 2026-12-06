'use client';

import Image from 'next/image';
import {
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
} from 'lucide-react';
import { NAV_PAGE_META } from '@/lib/nav-config';
import { MyCgcLogo } from '@/components/Logo';
import type { NavPage, PortalSnapshot } from '@/types/portal';

export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'cgc_mate_sidebar_collapsed_v1';

interface SidebarNavItem {
  id: NavPage;
  label: string;
  icon: LucideIcon;
  badge?: string;
  badgeTone?: 'brand' | 'live' | 'safe' | 'warn' | 'risk' | 'neutral';
}

interface DesktopSidebarProps {
  activePage: NavPage;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate: (page: NavPage) => void;
  snapshot: PortalSnapshot;
  overallPct: number;
  attendanceGoal: number;
  pendingFeesCount: number;
  eventsNoticesCount: number;
  isLiveClass: boolean;
  nextExamDays: number | null;
  initials: string;
}

const BADGE_CLASSES: Record<NonNullable<SidebarNavItem['badgeTone']>, string> = {
  brand: 'bg-[var(--brand-soft)] text-[var(--brand-spine)]',
  live: 'bg-[var(--live-blue)]/15 text-[var(--live-blue)] dark:bg-[var(--live-blue)]/30 dark:text-[#93A8FF]',
  safe: 'bg-[var(--status-safe-bg)] text-[var(--status-safe)]',
  warn: 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]',
  risk: 'bg-[var(--status-risk-bg)] text-[var(--status-risk)]',
  neutral: 'bg-[var(--bg-inset)] text-[var(--text-mute)]',
};

function resolveCgpaBadge(snapshot: PortalSnapshot): string | undefined {
  const raw = snapshot.identity.cgpa?.trim();
  if (raw && !/^(-+|n\/?a|0(\.0+)?)$/i.test(raw)) {
    return raw;
  }
  const latest = snapshot.spiCpiHistory?.[snapshot.spiCpiHistory.length - 1];
  if (latest && latest.cpi > 0) {
    return latest.cpi.toFixed(2);
  }
  return undefined;
}

export function DesktopSidebar({
  activePage,
  collapsed,
  onToggleCollapse,
  onNavigate,
  snapshot,
  overallPct,
  attendanceGoal,
  pendingFeesCount,
  eventsNoticesCount,
  isLiveClass,
  nextExamDays,
  initials,
}: DesktopSidebarProps) {
  const attendanceTone: SidebarNavItem['badgeTone'] =
    overallPct >= attendanceGoal
      ? 'safe'
      : overallPct >= attendanceGoal - 5
        ? 'warn'
        : 'risk';

  const cgpaBadge = resolveCgpaBadge(snapshot);

  const navItems: SidebarNavItem[] = [
    {
      id: 'today',
      label: NAV_PAGE_META.today.label,
      icon: NAV_PAGE_META.today.icon,
      badge: isLiveClass ? '● Live' : undefined,
      badgeTone: 'live',
    },
    {
      id: 'attendance',
      label: NAV_PAGE_META.attendance.label,
      icon: NAV_PAGE_META.attendance.icon,
      badge: `${Math.round(overallPct)}%`,
      badgeTone: attendanceTone,
    },
    {
      id: 'routine',
      label: NAV_PAGE_META.routine.label,
      icon: NAV_PAGE_META.routine.icon,
    },
    {
      id: 'marks',
      label: NAV_PAGE_META.marks.label,
      icon: NAV_PAGE_META.marks.icon,
      badge: cgpaBadge,
      badgeTone: 'brand',
    },
    {
      id: 'datesheet',
      label: NAV_PAGE_META.datesheet.label,
      icon: NAV_PAGE_META.datesheet.icon,
      badge:
        nextExamDays !== null
          ? nextExamDays === 0
            ? 'Today'
            : `${nextExamDays}d`
          : undefined,
      badgeTone:
        nextExamDays !== null && nextExamDays <= 3 ? 'warn' : 'neutral',
    },
    {
      id: 'academic',
      label: NAV_PAGE_META.academic.label,
      icon: NAV_PAGE_META.academic.icon,
    },
    {
      id: 'fees',
      label: NAV_PAGE_META.fees.label,
      icon: NAV_PAGE_META.fees.icon,
      badge: pendingFeesCount > 0 ? 'Due' : 'Clear',
      badgeTone: pendingFeesCount > 0 ? 'warn' : 'safe',
    },
    {
      id: 'events',
      label: NAV_PAGE_META.events.label,
      icon: NAV_PAGE_META.events.icon,
      badge: eventsNoticesCount > 0 ? String(eventsNoticesCount) : undefined,
      badgeTone: 'brand',
    },
  ];

  const renderNavButton = (item: SidebarNavItem, customAvatar?: boolean) => {
    const active = activePage === item.id;
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onNavigate(item.id)}
        title={item.label}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        className={`group w-full flex items-center rounded-2xl text-[13px] font-semibold transition-colors motion-reduce:transition-none ${
          collapsed ? 'justify-center px-0 h-10' : 'gap-2.5 px-3 py-2'
        } ${
          active
            ? 'bg-[var(--brand-soft)] text-[var(--brand-spine)] border border-[var(--brand-spine)]/30'
            : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-inset)] hover:text-[var(--text-ink)]'
        }`}
      >
        {customAvatar && snapshot.identity.photoDataUrl ? (
          <span className="h-[18px] w-[18px] rounded-full overflow-hidden shrink-0 border border-[var(--border-rule)] bg-[var(--bg-inset)] flex items-center justify-center">
            <Image
              src={snapshot.identity.photoDataUrl}
              alt=""
              width={18}
              height={18}
              unoptimized
              className="h-full w-full object-cover object-top"
            />
          </span>
        ) : customAvatar && initials ? (
          <span className="h-[18px] w-[18px] rounded-full shrink-0 bg-[var(--bg-inset)] text-[9px] font-bold flex items-center justify-center text-[var(--text-ink)] border border-[var(--border-rule)]">
            {initials}
          </span>
        ) : (
          <Icon className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
        )}

        {!collapsed && (
          <>
            <span className="truncate flex-1 text-left">{item.label}</span>
            {item.badge && (
              <span
                className={`tnum shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold leading-none ${
                  BADGE_CLASSES[item.badgeTone ?? 'neutral']
                }`}
              >
                {item.badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label="Desktop workspace navigation"
      className={`hidden md:flex flex-col sticky top-0 h-dvh shrink-0 z-30 glass-topbar !border-b-0 border-r border-[var(--border-rule)] transition-[width] duration-200 motion-reduce:transition-none ${
        collapsed ? 'w-[72px]' : 'w-[244px]'
      }`}
    >
      {/* Top brand & collapse header */}
      <div
        className={`shrink-0 h-14 border-b border-[var(--border-rule)] ${
          collapsed
            ? 'flex items-center justify-center px-2'
            : 'flex items-center justify-between gap-2 px-3.5'
        }`}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={false}
            aria-label="Expand sidebar"
            title="Expand sidebar ([)"
            className="group relative w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[var(--bg-inset)] transition-colors motion-reduce:transition-none"
          >
            <span className="inline-flex items-center justify-center opacity-100 group-hover:opacity-0 group-focus-visible:opacity-0 transition-opacity motion-reduce:transition-none">
              <MyCgcLogo size={30} />
            </span>
            <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity motion-reduce:transition-none text-[var(--text-ink)]">
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        ) : (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <MyCgcLogo size={32} />
              <div className="font-display text-sm font-bold text-[var(--text-ink)] leading-tight truncate">
                My CGC
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded
              aria-label="Collapse sidebar"
              title="Collapse sidebar ([)"
              className="h-8 w-8 rounded-xl shrink-0 inline-flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-inset)] transition-colors motion-reduce:transition-none"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Primary 1-click navigation */}
      <nav
        aria-label="Workspace sections"
        className="flex-1 overflow-y-auto glass-scrollbar px-2.5 py-3 space-y-1"
      >
        {navItems.map((item) => renderNavButton(item))}
      </nav>

      {/* Bottom Account anchor */}
      <div className="shrink-0 border-t border-[var(--border-rule)] p-2.5 space-y-1">
        {renderNavButton(
          {
            id: 'profile',
            label: NAV_PAGE_META.profile.label,
            icon: NAV_PAGE_META.profile.icon,
          },
          true,
        )}
        {renderNavButton({
          id: 'settings',
          label: NAV_PAGE_META.settings.label,
          icon: NAV_PAGE_META.settings.icon,
        })}
      </div>
    </aside>
  );
}
