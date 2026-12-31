'use client';

import { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { ChevronRight, Clock, Layers, Zap } from 'lucide-react';
import { formatDateDdMmYyyy } from '@/lib/format';
import { NAV_PAGE_META } from '@/lib/nav-config';
import { DashboardSkeleton } from '@/components/Skeletons';
import { SyncSplitButton } from '@/components/SyncSplitButton';
import type { NavPage, PortalSnapshot, UserSettings } from '@/types/portal';

const FeesPanel = dynamic(
  () => import('@/components/hub/FeesPanel').then((m) => m.FeesPanel),
  { loading: () => <DashboardSkeleton label="Loading fees…" /> },
);
const AcademicPanel = dynamic(
  () => import('@/components/hub/AcademicPanel').then((m) => m.AcademicPanel),
  { loading: () => <DashboardSkeleton label="Loading academic hub…" /> },
);
const EventsNoticesPanel = dynamic(
  () => import('@/components/hub/EventsNoticesPanel').then((m) => m.EventsNoticesPanel),
  { loading: () => <DashboardSkeleton label="Loading events & notices…" /> },
);
const ProfilePanel = dynamic(
  () => import('@/components/hub/ProfilePanel').then((m) => m.ProfilePanel),
  { loading: () => <DashboardSkeleton label="Loading profile…" /> },
);
const SettingsPanel = dynamic(
  () => import('@/components/hub/SettingsPanel').then((m) => m.SettingsPanel),
  { loading: () => <DashboardSkeleton label="Loading settings…" /> },
);

export type HubSection =
  | 'more'
  | 'fees'
  | 'academic'
  | 'events'
  | 'profile'
  | 'settings';

export interface HubViewProps {
  snapshot: PortalSnapshot;
  section: HubSection;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSelectSection: (page: NavPage) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  isSyncing: boolean;
  syncStage?: string | null;
  batchProgress?: { done: number; total: number } | null;
  lastSyncMode?: 'quick' | 'full' | null;
  syncToast: string | null;
  onSyncNow: () => void;
  onFullSync?: () => void;
  verifyingPortal: boolean;
  verifyMessage: string | null;
  onVerifyPortal: () => void;
  onOpenTour?: () => void;
  onOpenPrivacy?: () => void;
  animateKey?: number | string;
}

const CAMPUS_MODULES = [
  { id: 'marks' as NavPage, title: NAV_PAGE_META.marks.label, icon: NAV_PAGE_META.marks.icon },
  { id: 'datesheet' as NavPage, title: NAV_PAGE_META.datesheet.label, icon: NAV_PAGE_META.datesheet.icon },
  { id: 'fees' as NavPage, title: NAV_PAGE_META.fees.label, icon: NAV_PAGE_META.fees.icon },
  { id: 'academic' as NavPage, title: NAV_PAGE_META.academic.label, icon: NAV_PAGE_META.academic.icon },
  { id: 'events' as NavPage, title: NAV_PAGE_META.events.label, icon: NAV_PAGE_META.events.icon },
] as const;

const SETTINGS_MODULE = {
  id: 'settings' as NavPage,
  title: NAV_PAGE_META.settings.label,
  icon: NAV_PAGE_META.settings.icon,
} as const;

const DESKTOP_HUB_MODULES = [...CAMPUS_MODULES, SETTINGS_MODULE] as const;

/**
 * More Hub & Secondary Modules:
 * - "more": Sync with ERP card + M3 grouped Campus & Settings cards on mobile (< lg), 2-col grid on desktop
 * - Sub-panels lazy-loaded via next/dynamic for smaller initial bundle
 */
export function HubView({
  snapshot,
  section,
  settings,
  onUpdateSettings,
  onSelectSection,
  onOpenLogin,
  onLogout,
  isSyncing,
  syncStage,
  batchProgress,
  lastSyncMode,
  syncToast,
  onSyncNow,
  onFullSync,
  verifyingPortal,
  verifyMessage,
  onVerifyPortal,
  onOpenTour,
  onOpenPrivacy,
  animateKey,
}: HubViewProps) {
  const syncedDateTime = useMemo(() => {
    const d = new Date(snapshot.syncedAt);
    if (Number.isNaN(d.getTime())) return 'Recently';
    const fullDate = formatDateDdMmYyyy(snapshot.syncedAt);
    const shortDate = fullDate.replace(/^(\d{2}\/\d{2})\/\d{2}(\d{2})$/, '$1/$2');
    return `${shortDate} · ${d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }, [snapshot.syncedAt]);

  const lastSyncMeta =
    lastSyncMode === 'quick'
      ? { color: '#F08A38', label: 'Last: Quick Sync', Icon: Zap }
      : lastSyncMode === 'full'
        ? { color: '#4ADE80', label: 'Last: Full Sync', Icon: Layers }
        : { color: '#9AA3B8', label: 'Last synced', Icon: null };

  return (
    <div className="space-y-5">
      {section === 'more' && (
        <div className="flex flex-col gap-3 min-h-[calc(100svh-12rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] lg:min-h-0 lg:block lg:space-y-5">
          <section className="glass-dark-card p-4 sm:p-5 space-y-3.5 overflow-visible shrink-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col items-start gap-1.5 min-w-0 flex-1">
                <h2 className="font-display text-[15px] font-extrabold text-white tracking-tight leading-tight">
                  Sync with ERP
                </h2>
                {snapshot.identity.studentId && (
                  <span className="inline-flex items-center rounded-full bg-white/[0.08] border border-white/[0.12] px-2.5 py-0.5 text-[11px] font-semibold text-slate-300 tnum">
                    ID · {snapshot.identity.studentId}
                  </span>
                )}
              </div>

              <div className="shrink-0">
                <SyncSplitButton
                  isSyncing={isSyncing}
                  syncStage={syncStage}
                  batchProgress={batchProgress}
                  syncToast={syncToast}
                  onQuickSync={onSyncNow}
                  onFullSync={onFullSync ?? onSyncNow}
                  variant="dark-card"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-[11.5px]">
              <span
                className="inline-flex items-center gap-1.5 font-semibold min-w-0 truncate"
                style={{ color: lastSyncMeta.color }}
              >
                {lastSyncMeta.Icon && (
                  <lastSyncMeta.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{lastSyncMeta.label}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[#9AA3B8] tnum font-medium shrink-0">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{syncedDateTime}</span>
              </span>
            </div>
          </section>

          {/* Mobile (< lg): M3 grouped Campus card + dedicated Settings card (static 100svh fit) */}
          <div className="lg:hidden flex-1 flex flex-col gap-3">
            <div className="rounded-[22px] border border-[var(--border-rule)] bg-[var(--bg-paper)] divide-y divide-[var(--border-subtle)] overflow-hidden flex-1 flex flex-col">
              {CAMPUS_MODULES.map(({ id, title, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectSection(id)}
                  className="flex-1 min-h-[54px] w-full px-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-inset)]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="h-9 w-9 rounded-xl shrink-0 flex items-center justify-center"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        color: 'var(--brand-spine)',
                      }}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </div>
                    <div className="text-[13.5px] font-bold text-[var(--text-ink)] truncate">
                      {title}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className="shrink-0 rounded-[22px] border border-[var(--border-rule)] bg-[var(--bg-paper)] overflow-hidden">
              <button
                type="button"
                onClick={() => onSelectSection(SETTINGS_MODULE.id)}
                className="h-[68px] w-full px-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-inset)]/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="h-9 w-9 rounded-xl shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      color: 'var(--brand-spine)',
                    }}
                  >
                    <SETTINGS_MODULE.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </div>
                  <div className="text-[13.5px] font-bold text-[var(--text-ink)] truncate">
                    {SETTINGS_MODULE.title}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Desktop (lg+): Clean 2-column grid */}
          <div className="hidden lg:grid lg:grid-cols-2 lg:gap-3.5">
            {DESKTOP_HUB_MODULES.map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectSection(id)}
                className="spine-card p-5 flex items-center justify-between gap-3 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="h-11 w-11 rounded-[16px] shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      color: 'var(--brand-spine)',
                    }}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="text-sm font-bold text-[var(--text-ink)] truncate">{title}</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'fees' && <FeesPanel snapshot={snapshot} animateKey={animateKey} />}
      {section === 'academic' && <AcademicPanel snapshot={snapshot} />}
      {section === 'events' && <EventsNoticesPanel snapshot={snapshot} />}
      {section === 'profile' && <ProfilePanel snapshot={snapshot} />}
      {section === 'settings' && (
        <SettingsPanel
          snapshot={snapshot}
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onOpenLogin={onOpenLogin}
          onLogout={onLogout}
          verifyingPortal={verifyingPortal}
          verifyMessage={verifyMessage}
          onVerifyPortal={onVerifyPortal}
          onOpenTour={onOpenTour}
          onOpenPrivacy={onOpenPrivacy}
        />
      )}
    </div>
  );
}
