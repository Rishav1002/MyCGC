'use client';

import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Bell, ChevronRight, Megaphone, X } from 'lucide-react';
import {
  detectSlashDateOrder,
  formatDateDdMmYyyy,
  formatFeeType,
  formatPct,
} from '@/lib/format';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import type { FeeItem, NavPage, PortalSnapshot, SubjectAttendance } from '@/types/portal';

interface NotificationsPopoverProps {
  open: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onNavigate: (page: NavPage) => void;
  unreadCount: number;
  pendingFees: FeeItem[];
  belowGoalSubjects: SubjectAttendance[];
  attendanceGoal: number;
  snapshot: PortalSnapshot;
}

export function NotificationsPopover({
  open,
  panelRef,
  onClose,
  onNavigate,
  unreadCount,
  pendingFees,
  belowGoalSubjects,
  attendanceGoal,
  snapshot,
}: NotificationsPopoverProps) {
  useFocusTrap(open, panelRef, onClose);

  if (!open || typeof document === 'undefined') return null;

  const eventDateOrder = detectSlashDateOrder(
    snapshot.events.flatMap((ev) => [ev.fromDate, ev.toDate]),
  );

  return createPortal(
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[90] bg-black/35 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        data-notif-panel="true"
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        onClick={(e) => e.stopPropagation()}
        className="fixed inset-x-3 top-[calc(74px+env(safe-area-inset-top,0px))] md:top-16 z-[91] sm:inset-x-auto sm:left-auto right-4 md:right-6 sm:w-[360px]
          rounded-[26px] p-4 space-y-3
          backdrop-blur-2xl bg-[var(--bg-paper)]/90
          border border-[var(--border-rule)] shadow-2xl
          origin-top-right max-h-[calc(100dvh-100px-env(safe-area-inset-top,0px))] overflow-y-auto
          popover-enter"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-[var(--text-ink)]">Activity</span>
            {unreadCount > 0 && (
              <span className="rounded-full px-2 py-0.5 text-[11px] font-bold bg-[var(--brand-soft)] text-[var(--brand-text)]">
                {unreadCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Notifications"
            className="relative h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-inset)] transition-colors before:content-[''] before:absolute before:-inset-2"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {pendingFees.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onNavigate('fees');
              onClose();
            }}
            className="w-full rounded-2xl p-3 flex items-center gap-3 text-left transition-opacity hover:opacity-80"
            style={{
              background: 'color-mix(in srgb, var(--status-warn-bg) 60%, transparent)',
              border: '1px solid color-mix(in srgb, var(--status-warn) 25%, transparent)',
            }}
          >
            <span
              className="shrink-0 h-9 w-9 rounded-xl flex items-center justify-center"
              style={{ background: 'color-mix(in srgb, var(--status-warn) 20%, transparent)' }}
            >
              <AlertTriangle className="h-[18px] w-[18px]" style={{ color: 'var(--status-warn)' }} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[var(--text-ink)] truncate">
                ₹{pendingFees.reduce((s, f) => s + f.amount, 0).toLocaleString('en-IN')} fee due
              </div>
              <div className="text-[11px] text-[var(--text-mute)] truncate mt-0.5">
                {pendingFees.map((f) => formatFeeType(f.feeType)).join(', ')}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" />
          </button>
        )}

        {belowGoalSubjects.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onNavigate('attendance');
              onClose();
            }}
            className="w-full rounded-2xl p-3 flex items-center gap-3 text-left transition-opacity hover:opacity-80"
            style={{
              background: 'color-mix(in srgb, var(--status-risk-bg) 60%, transparent)',
              border: '1px solid color-mix(in srgb, var(--status-risk) 25%, transparent)',
            }}
          >
            <span
              className="shrink-0 h-9 w-9 rounded-xl flex items-center justify-center"
              style={{ background: 'color-mix(in srgb, var(--status-risk) 20%, transparent)' }}
            >
              <AlertTriangle className="h-4.5 w-4.5" style={{ color: 'var(--status-risk)' }} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[var(--text-ink)] truncate">
                {belowGoalSubjects.length} subject{belowGoalSubjects.length > 1 ? 's' : ''} below{' '}
                {attendanceGoal}%
              </div>
              <div className="text-[11px] text-[var(--text-mute)] truncate mt-0.5">
                {belowGoalSubjects
                  .slice(0, 3)
                  .map((s) => `${s.shortCode} ${formatPct(s.portalPct)}%`)
                  .join(', ')}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" />
          </button>
        )}

        {(snapshot.events.length > 0 || snapshot.notices.length > 0) && (
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            {snapshot.events.slice(0, 2).map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => {
                  onNavigate('events');
                  onClose();
                }}
                className="w-full rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-2.5 flex items-start gap-2.5 text-left hover:bg-[var(--bg-inset-hover)] transition-colors"
              >
                <span className="shrink-0 h-7 w-7 rounded-lg bg-[var(--brand-soft)] flex items-center justify-center">
                  <Megaphone className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-ink)] truncate">
                    {ev.title}
                  </div>
                  <div className="tnum text-[11px] text-[var(--text-mute)] mt-0.5">
                    {formatDateDdMmYyyy(ev.fromDate, eventDateOrder)} · {ev.category}
                  </div>
                </div>
              </button>
            ))}

            {snapshot.notices.slice(0, 2).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onNavigate('events');
                  onClose();
                }}
                className="w-full rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-2.5 flex items-start gap-2.5 text-left hover:bg-[var(--bg-inset-hover)] transition-colors"
              >
                <span className="shrink-0 h-7 w-7 rounded-lg bg-[var(--bg-paper)] border border-[var(--border-subtle)] flex items-center justify-center">
                  <Bell className="h-3.5 w-3.5 text-[var(--text-mute)]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--text-ink)] truncate">
                    {n.title}
                  </div>
                  <div className="tnum text-[11px] text-[var(--text-mute)] mt-0.5">
                    {formatDateDdMmYyyy(n.date)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)] text-xs">
          <span className="text-[var(--text-mute)]">
            {unreadCount === 0
              ? 'All caught up'
              : `${unreadCount} item${unreadCount > 1 ? 's' : ''}`}
          </span>
          <button
            type="button"
            onClick={() => {
              onNavigate('events');
              onClose();
            }}
            className="font-semibold text-[var(--brand-text)] hover:underline"
          >
            View all events →
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
