'use client';

import Image from 'next/image';
import { Bell, Moon, Smartphone, Sun } from 'lucide-react';
import type { ThemeMode } from '@/types/portal';

interface PortalHeaderProps {
  studentName: string;
  courseAndSem: string;
  initials: string;
  photoDataUrl: string | null;
  theme: ThemeMode;
  notifOpen: boolean;
  showUnreadDot: boolean;
  onOpenProfile: () => void;
  onToggleNotifications: () => void;
  onToggleTheme: () => void;
  className?: string;
}

export function PortalHeader({
  studentName,
  courseAndSem,
  initials,
  photoDataUrl,
  theme,
  notifOpen,
  showUnreadDot,
  onOpenProfile,
  onToggleNotifications,
  onToggleTheme,
  className = '',
}: PortalHeaderProps) {
  return (
    <header className={`glass-topbar sticky top-0 z-40 pwa-safe-top pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] ${className}`}>
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-3 min-w-0 text-left group"
        >
          <div className="relative shrink-0">
            <div className="h-10 w-10 rounded-full border border-[var(--border-rule)] bg-[var(--bg-inset)] overflow-hidden flex items-center justify-center text-xs font-bold text-[var(--text-ink)] shadow-sm">
              {photoDataUrl ? (
                <Image
                  src={photoDataUrl}
                  alt={studentName}
                  width={40}
                  height={40}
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
            <div className="truncate text-sm sm:text-[15px] font-bold text-[var(--text-ink)] leading-tight group-hover:text-[var(--brand-spine)] transition-colors">
              {studentName}
            </div>
            <div className="truncate text-xs font-medium text-[var(--text-mute)] tnum mt-0.5">
              {courseAndSem}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              data-notif-trigger="true"
              onClick={(e) => {
                e.stopPropagation();
                onToggleNotifications();
              }}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className="spine-control h-10 w-10 !rounded-full flex items-center justify-center text-[var(--text-ink)] relative"
            >
              <Bell className="h-[18px] w-[18px]" />
              {showUnreadDot && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-2.5 h-2 w-2 rounded-full bg-[var(--brand-spine)] ring-2 ring-[var(--bg-paper-solid)]"
                />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            title={`Theme: ${theme === 'auto' ? 'System' : theme}`}
            aria-label={`Theme: ${theme === 'auto' ? 'System' : theme}`}
            className="spine-control h-10 w-10 !rounded-full flex items-center justify-center text-[var(--text-ink)]"
          >
            {theme === 'auto' ? (
              <Smartphone className="h-[18px] w-[18px]" />
            ) : theme === 'dark' ? (
              <Moon className="h-[18px] w-[18px]" />
            ) : (
              <Sun className="h-[18px] w-[18px] text-[var(--brand-spine)]" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
