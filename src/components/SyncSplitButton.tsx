'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';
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
  onQuickSync: () => void;
  onFullSync: () => void;
}

export function SyncSplitButton({
  isSyncing,
  syncStage,
  batchProgress,
  onQuickSync,
  onFullSync,
}: SyncSplitButtonProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const { hasBatch, syncProgress } = useSyncProgress(isSyncing, batchProgress, {
    basePct: 18,
  });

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
  const syncingLabel = hasBatch
    ? `Syncing · ${batchProgress!.done}/${batchProgress!.total}d`
    : 'Syncing…';

  const renderLiquidContent = (textClass: string) => (
    <div
      className={`flex items-center justify-center gap-1.5 px-4 w-full h-9 text-xs font-bold tnum ${textClass}`}
    >
      <RefreshCw
        className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span className="truncate">{syncingLabel}</span>
    </div>
  );

  return (
    <div ref={wrapRef} className="relative inline-flex overflow-visible">
      {isSyncing ? (
        <div
          role="status"
          aria-live="polite"
          aria-label={syncStage || syncingLabel}
          className="relative overflow-hidden rounded-full h-9 min-w-[132px] bg-[var(--bg-inset)] border border-[var(--brand-spine)]/40 text-[var(--text-ink)] select-none"
        >
          {/* Base unfilled track label (high-contrast in light & dark mode) */}
          <div className="relative z-10">{renderLiquidContent('')}</div>

          {/* Clipped orange liquid water-fill layer + mirrored high-contrast dark label */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-20 overflow-hidden bg-[var(--brand-spine)] transition-[clip-path] duration-300 ease-out motion-reduce:transition-none ${
              hasBatch ? '' : 'liquid-indeterminate-fill'
            }`}
            style={
              hasBatch
                ? { clipPath: `inset(0 ${Math.max(0, 100 - syncProgress)}% 0 0)` }
                : undefined
            }
          >
            {/* Dual flowing liquid wave crest */}
            <svg
              viewBox="0 0 240 20"
              preserveAspectRatio="none"
              className="liquid-wave-flow absolute top-0 left-0 w-[200%] h-2.5 opacity-35"
            >
              <path
                d="M0,10 C30,2 60,18 90,10 C120,2 150,18 180,10 C210,2 225,14 240,10 L240,0 L0,0 Z"
                fill="#FFFFFF"
              />
            </svg>
            <svg
              viewBox="0 0 240 20"
              preserveAspectRatio="none"
              className="liquid-wave-flow-slow absolute bottom-0 left-0 w-[200%] h-2.5 opacity-25"
            >
              <path
                d="M0,10 C30,18 60,2 90,10 C120,18 150,2 180,10 C210,18 225,6 240,10 L240,20 L0,20 Z"
                fill="#101218"
              />
            </svg>

            {renderLiquidContent('relative z-10 text-[#101218]')}
          </div>
        </div>
      ) : (
        <div className="inline-flex items-center rounded-full bg-[var(--brand-spine)] text-[#101218] shadow-sm">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onQuickSync();
            }}
            aria-label="Quick Sync"
            className="h-9 pl-3.5 pr-2.5 rounded-l-full inline-flex items-center gap-1.5 text-xs font-bold hover:opacity-90 transition-opacity motion-reduce:transition-none cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Sync options"
            aria-expanded={effectiveMenuOpen}
            aria-haspopup="menu"
            className="h-9 px-2 rounded-r-full border-l border-black/15 inline-flex items-center justify-center hover:opacity-90 transition-opacity motion-reduce:transition-none cursor-pointer"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none ${
                effectiveMenuOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>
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
