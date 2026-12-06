'use client';

import Image from 'next/image';
import {
  Bell,
  Check,
  Monitor,
  Moon,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { SyncSplitButton } from '@/components/SyncSplitButton';
import type { ThemeMode } from '@/types/portal';

interface DesktopTopBarProps {
  studentName: string;
  courseAndSem: string;
  initials: string;
  photoDataUrl: string | null;
  isDemo: boolean;
  theme: ThemeMode;
  isSyncing: boolean;
  syncStage?: string | null;
  batchProgress?: { done: number; total: number } | null;
  syncToast: string | null;
  notifOpen: boolean;
  showUnreadDot: boolean;
  onOpenProfile: () => void;
  onOpenCommandPalette: () => void;
  onToggleNotifications: () => void;
  onQuickSync: () => void;
  onFullSync: () => void;
  onToggleTheme: () => void;
}

export function DesktopTopBar({
  studentName,
  courseAndSem,
  initials,
  photoDataUrl,
  isDemo,
  theme,
  isSyncing,
  syncStage,
  batchProgress,
  syncToast,
  notifOpen,
  showUnreadDot,
  onOpenProfile,
  onOpenCommandPalette,
  onToggleNotifications,
  onQuickSync,
  onFullSync,
  onToggleTheme,
}: DesktopTopBarProps) {
  return (
    <header className="hidden md:flex sticky top-0 z-30 h-14 items-center justify-between gap-4 px-4 md:px-6 glass-topbar">
      {/* Left: Student Profile Identity */}
      <button
        type="button"
        onClick={onOpenProfile}
        className="flex items-center gap-3 min-w-0 text-left group"
      >
        <div className="relative shrink-0">
          <div className="h-9 w-9 rounded-full border border-[var(--border-rule)] bg-[var(--bg-inset)] overflow-hidden flex items-center justify-center text-xs font-bold text-[var(--text-ink)] shadow-sm">
            {photoDataUrl ? (
              <Image
                src={photoDataUrl}
                alt={studentName}
                width={36}
                height={36}
                unoptimized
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
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-sm font-bold text-[var(--text-ink)] leading-tight group-hover:text-[var(--brand-spine)] transition-colors motion-reduce:transition-none">
              {studentName}
            </span>
            {isDemo && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] border border-[var(--brand-spine)]/30 px-2 py-0.5 text-[10px] font-bold text-[var(--brand-spine)] shrink-0">
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Demo
              </span>
            )}
          </div>
          <div className="truncate text-[11px] font-medium text-[var(--text-mute)] tnum mt-0.5">
            {courseAndSem}
          </div>
        </div>
      </button>

      {/* Right: Quick Jump, Notifications, Dual Sync, Theme */}
      <div className="flex items-center gap-2 shrink-0">
        {syncToast && !isSyncing && (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1 rounded-full bg-[var(--status-safe-bg)] text-[var(--status-safe)] px-2.5 py-1 text-[11px] font-bold shrink-0"
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            {syncToast}
          </span>
        )}

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open Quick Jump command palette"
          className="h-9 min-w-[140px] lg:min-w-[200px] rounded-full bg-[var(--bg-inset)] hover:bg-[var(--bg-inset-hover)] border border-[var(--border-rule)] px-3.5 inline-flex items-center justify-between gap-3 text-xs text-[var(--text-mute)] hover:text-[var(--text-ink)] transition-colors motion-reduce:transition-none"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-[var(--text-mute)]" aria-hidden="true" />
            <span>Quick Jump…</span>
          </span>
          <kbd className="rounded-md bg-[var(--bg-paper-solid)] border border-[var(--border-rule)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          data-notif-trigger="true"
          onClick={(e) => {
            e.stopPropagation();
            onToggleNotifications();
          }}
          aria-label="Notifications"
          aria-expanded={notifOpen}
          className="spine-control h-9 w-9 !rounded-full flex items-center justify-center text-[var(--text-ink)] relative"
        >
          <Bell className="h-4 w-4" />
          {showUnreadDot && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-[var(--brand-spine)] ring-2 ring-[var(--bg-paper-solid)]"
            />
          )}
        </button>

        <SyncSplitButton
          isSyncing={isSyncing}
          syncStage={syncStage}
          batchProgress={batchProgress}
          onQuickSync={onQuickSync}
          onFullSync={onFullSync}
        />

        <button
          type="button"
          onClick={onToggleTheme}
          title={`Theme: ${theme === 'auto' ? 'System' : theme}`}
          aria-label={`Theme: ${theme === 'auto' ? 'System' : theme}`}
          className="spine-control h-9 w-9 !rounded-full flex items-center justify-center text-[var(--text-ink)]"
        >
          {theme === 'auto' ? (
            <Monitor className="h-4 w-4" />
          ) : theme === 'dark' ? (
            <Moon className="h-4 w-4" />
          ) : (
            <Sun className="h-4 w-4 text-[var(--brand-spine)]" />
          )}
        </button>
      </div>
    </header>
  );
}
