'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, RefreshCw } from 'lucide-react';
import { SYNC_MODES } from '@/lib/nav-config';
import { useSyncProgress } from '@/hooks/useSyncProgress';

interface SyncModeMenuProps {
  onQuickSync: () => void;
  onFullSync: () => void;
  onClose: () => void;
  className?: string;
}

export function SyncModeMenu({
  onQuickSync,
  onFullSync,
  onClose,
  className = 'right-0 top-full mt-2',
}: SyncModeMenuProps) {
  return (
    <div
      role="menu"
      aria-label="Sync modes"
      className={`absolute z-[75] w-64 rounded-2xl border border-[var(--border-rule)] bg-[var(--bg-paper-solid)] shadow-2xl p-1.5 space-y-1 popover-enter ${className}`}
    >
      {(
        [
          { meta: SYNC_MODES.quick, handler: onQuickSync },
          { meta: SYNC_MODES.full, handler: onFullSync },
        ] as const
      ).map(({ meta, handler }) => {
        const SyncIcon = meta.icon;
        return (
          <button
            key={meta.mode}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              handler();
            }}
            className="w-full rounded-xl px-3 py-2 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--bg-inset)] transition-colors motion-reduce:transition-none cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--text-ink)]">
                {meta.label}
              </div>
              <div className="text-[11px] text-[var(--text-mute)] mt-0.5">
                {meta.description}
              </div>
            </div>
            <SyncIcon
              className="h-3.5 w-3.5 shrink-0 text-[var(--brand-spine)]"
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );
}

interface SyncSplitButtonProps {
  isSyncing: boolean;
  syncStage?: string | null;
  batchProgress?: { done: number; total: number } | null;
  syncToast?: string | null;
  onQuickSync: () => void;
  onFullSync: () => void;
  variant?: 'default' | 'dark-card';
}

export function SyncSplitButton({
  isSyncing,
  syncStage,
  batchProgress,
  syncToast,
  onQuickSync,
  onFullSync,
  variant = 'default',
}: SyncSplitButtonProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const { syncProgress } = useSyncProgress(isSyncing, batchProgress);

  useEffect(() => {
    if (!menuOpen) return;

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (target && wrapRef.current?.contains(target)) return;
      setMenuOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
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
  }, [menuOpen]);

  const effectiveMenuOpen = menuOpen && !isSyncing;
  const stageLabel =
    syncStage && /logging/i.test(syncStage) ? 'Logging in…' : 'Syncing…';
  const showSyncedTick = Boolean(!isSyncing && syncToast === 'Synced');

  const trackClass =
    variant === 'dark-card'
      ? 'bg-white/10 border border-white/20 text-white'
      : 'bg-[var(--bg-inset)] border border-[var(--brand-spine)]/40 text-[var(--text-ink)]';

  return (
    <div ref={wrapRef} className="relative inline-flex overflow-visible">
      {isSyncing ? (
        <div
          role="status"
          aria-live="polite"
          aria-label={stageLabel}
          className={`relative overflow-hidden rounded-full h-9 w-[132px] px-3 inline-flex items-center justify-center select-none ${trackClass}`}
        >
          {/* Smooth minimal progress fill bar (no percentage text) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--brand-spine)] transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${syncProgress}%` }}
          />
          {/* Base track label */}
          <div className="relative z-10 inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
            <RefreshCw
              className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>{stageLabel}</span>
          </div>
          {/* High-contrast dark label clipped to match the orange fill */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-bold text-[#101218] whitespace-nowrap transition-[clip-path] duration-300 ease-out motion-reduce:transition-none"
            style={{
              clipPath: `inset(0 ${Math.max(0, 100 - syncProgress)}% 0 0)`,
            }}
          >
            <RefreshCw
              className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>{stageLabel}</span>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Sync options"
          aria-expanded={effectiveMenuOpen}
          aria-haspopup="menu"
          className={`h-9 w-[132px] px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap shadow-sm hover:opacity-90 transition-colors motion-reduce:transition-none cursor-pointer ${
            showSyncedTick
              ? 'bg-[var(--status-safe-bg)] text-[var(--status-safe)] border border-[var(--status-safe)]/35'
              : 'bg-[var(--brand-spine)] text-[#101218]'
          }`}
        >
          {showSyncedTick ? (
            <>
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Synced</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sync</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none ${
                  effectiveMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </>
          )}
        </button>
      )}

      {effectiveMenuOpen && (
        <SyncModeMenu
          onQuickSync={onQuickSync}
          onFullSync={onFullSync}
          onClose={() => setMenuOpen(false)}
          className="right-0 top-full mt-2"
        />
      )}
    </div>
  );
}
