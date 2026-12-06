'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Check,
  ChevronDown,
  ChevronRight,
  LogOut,
  PlayCircle,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { formatDateDdMmYyyy } from '@/lib/format';
import { NAV_PAGE_META } from '@/lib/nav-config';
import { useSyncProgress } from '@/hooks/useSyncProgress';
import { DashboardSkeleton } from '@/components/Skeletons';
import { SyncModeMenu } from '@/components/SyncSplitButton';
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
  syncToast: string | null;
  onSyncNow: () => void;
  onFullSync?: () => void;
  verifyingPortal: boolean;
  verifyMessage: string | null;
  onVerifyPortal: () => void;
  onDownloadDocument?: (url: string, fallbackTitle: string) => void;
  onOpenTour?: () => void;
  onOpenPrivacy?: () => void;
  animateKey?: number | string;
}

const HUB_MODULES = [
  { id: 'marks' as NavPage, title: NAV_PAGE_META.marks.label, icon: NAV_PAGE_META.marks.icon },
  { id: 'datesheet' as NavPage, title: NAV_PAGE_META.datesheet.label, icon: NAV_PAGE_META.datesheet.icon },
  { id: 'fees' as NavPage, title: NAV_PAGE_META.fees.label, icon: NAV_PAGE_META.fees.icon },
  { id: 'academic' as NavPage, title: NAV_PAGE_META.academic.label, icon: NAV_PAGE_META.academic.icon },
  { id: 'events' as NavPage, title: NAV_PAGE_META.events.label, icon: NAV_PAGE_META.events.icon },
  { id: 'settings' as NavPage, title: NAV_PAGE_META.settings.label, icon: NAV_PAGE_META.settings.icon },
] as const;

/**
 * More Hub & Secondary Modules:
 * - "more": Sync with ERP card + balanced 2-2-2 modules grid + Log out card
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
  const [syncMenuOpen, setSyncMenuOpen] = useState(false);
  const syncCardWrapRef = useRef<HTMLDivElement | null>(null);
  const { hasBatch, syncProgress } = useSyncProgress(isSyncing, batchProgress, {
    basePct: 16,
  });

  useEffect(() => {
    if (!syncMenuOpen) return;

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (target && syncCardWrapRef.current?.contains(target)) return;
      setSyncMenuOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSyncMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [syncMenuOpen]);

  const effectiveSyncMenuOpen = syncMenuOpen && !isSyncing;

  const syncedDateTime = useMemo(() => {
    const d = new Date(snapshot.syncedAt);
    if (Number.isNaN(d.getTime())) return 'Recently';
    return `${formatDateDdMmYyyy(snapshot.syncedAt)} · ${d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }, [snapshot.syncedAt]);

  return (
    <div className="space-y-5">
      {section === 'more' && (
        <div className="space-y-5">
          <div ref={syncCardWrapRef} className="relative">
            <section className="glass-dark-card relative overflow-hidden p-4">
              {isSyncing && (
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 z-0 pointer-events-none transition-[height] duration-300 ease-out motion-reduce:transition-none"
                  style={{
                    height: `${syncProgress}%`,
                    background: 'rgba(240, 138, 56, 0.88)',
                  }}
                >
                  <svg
                    viewBox="0 0 240 16"
                    preserveAspectRatio="none"
                    className="wave-svg-a absolute -top-3 left-0 w-[200%] h-3.5"
                  >
                    <path
                      d="M0,8 C30,1 60,15 90,8 C120,1 150,15 180,8 C210,1 225,12 240,8 L240,16 L0,16 Z"
                      fill="rgba(240, 138, 56, 0.88)"
                    />
                  </svg>
                  <svg
                    viewBox="0 0 240 16"
                    preserveAspectRatio="none"
                    className="wave-svg-b absolute -top-2.5 left-0 w-[200%] h-3 opacity-60"
                  >
                    <path
                      d="M0,8 C30,15 60,1 90,8 C120,15 150,1 180,8 C210,15 225,4 240,8 L240,16 L0,16 Z"
                      fill="rgba(255, 255, 255, 0.35)"
                    />
                  </svg>
                </div>
              )}

              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xs font-extrabold text-white tnum">
                      {!isSyncing
                        ? 'Sync with ERP'
                        : hasBatch
                          ? `Syncing · ${batchProgress!.done}/${batchProgress!.total}d`
                          : 'Syncing ERP…'}
                    </h2>
                    {snapshot.identity.studentId && (
                      <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold tnum bg-white/10 border border-white/15 text-white/90 shrink-0">
                        ID: {snapshot.identity.studentId}
                      </span>
                    )}
                    {syncToast && !isSyncing && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#22C55E]/20 text-[#4ADE80] px-2 py-0.5 text-[10.5px] font-bold shrink-0">
                        <Check className="h-3 w-3" />
                        {syncToast}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[11px] tnum mt-1 truncate ${
                      isSyncing ? 'text-white/85 font-medium' : 'text-[#9AA3B8]'
                    }`}
                  >
                    {isSyncing ? `${syncProgress}% complete` : `Last synced ${syncedDateTime}`}
                  </p>
                </div>

                <div className="shrink-0">
                  {isSyncing ? (
                    <button
                      type="button"
                      disabled
                      aria-label={syncStage || `Syncing ${syncProgress}%`}
                      className="h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#10141E]/60 border border-white/20 text-white text-xs font-bold tnum"
                    >
                      <RefreshCw
                        className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      <span>{syncProgress}%</span>
                    </button>
                  ) : (
                    <div className="rounded-full inline-flex items-stretch overflow-hidden bg-[var(--brand-spine)] text-[#101218] shadow-sm">
                      <button
                        type="button"
                        onClick={() => {
                          setSyncMenuOpen(false);
                          onSyncNow();
                        }}
                        aria-label="Quick Sync"
                        className="h-9 pl-3.5 pr-2.5 inline-flex items-center gap-1.5 text-xs font-bold hover:opacity-90 transition-opacity motion-reduce:transition-none cursor-pointer"
                      >
                        <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Sync</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSyncMenuOpen((prev) => !prev)}
                        aria-label="Sync options"
                        aria-expanded={effectiveSyncMenuOpen}
                        aria-haspopup="menu"
                        className="h-9 px-2 border-l border-black/15 inline-flex items-center justify-center hover:opacity-90 transition-opacity motion-reduce:transition-none cursor-pointer"
                      >
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none ${
                            effectiveSyncMenuOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {effectiveSyncMenuOpen && (
              <SyncModeMenu
                onQuickSync={onSyncNow}
                onFullSync={onFullSync ?? onSyncNow}
                onClose={() => setSyncMenuOpen(false)}
                className="right-0 top-[calc(100%+8px)]"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {HUB_MODULES.map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectSection(id)}
                className="spine-card p-5 flex items-center justify-between gap-3 text-left hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="h-11 w-11 rounded-[16px] shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      color: 'var(--brand-spine)',
                    }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-[var(--text-ink)] truncate">{title}</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" />
              </button>
            ))}
          </div>

          {onOpenTour && (
            <section className="spine-card p-4 sm:p-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="h-10 w-10 rounded-[14px] shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: 'var(--brand-soft)', color: 'var(--brand-spine)' }}
                >
                  <PlayCircle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-ink)]">Feature Tour</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenTour}
                className="shrink-0 min-h-[36px] rounded-full bg-[var(--brand-spine)] px-4 py-1.5 text-xs font-bold text-[#101218] hover:opacity-90 transition-opacity"
              >
                Start Tour
              </button>
            </section>
          )}

          <section className="spine-card p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[var(--text-ink)]">Account Session</div>
              <div className="text-xs text-[var(--text-mute)] tnum truncate">
                {snapshot.identity.name} · ID: {snapshot.identity.studentId}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="shrink-0 min-h-[36px] rounded-full border border-[var(--border-rule)] px-3.5 py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
              style={{ color: 'var(--status-risk)', backgroundColor: 'var(--status-risk-bg)' }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </section>
        </div>
      )}

      {section === 'fees' && <FeesPanel snapshot={snapshot} animateKey={animateKey} />}
      {section === 'academic' && <AcademicPanel snapshot={snapshot} />}
      {section === 'events' && <EventsNoticesPanel snapshot={snapshot} />}
      {section === 'profile' && <ProfilePanel snapshot={snapshot} />}
      {section === 'settings' && (
        <SettingsPanel
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onOpenLogin={onOpenLogin}
          onLogout={onLogout}
          verifyingPortal={verifyingPortal}
          verifyMessage={verifyMessage}
          onVerifyPortal={onVerifyPortal}
          onOpenPrivacy={onOpenPrivacy}
        />
      )}
    </div>
  );
}
