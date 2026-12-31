'use client';

import { useRef } from 'react';
import {
  Building2,
  ExternalLink,
  HardDrive,
  Lock,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { MyCgcLogo } from '@/components/Logo';
import { useFocusTrap } from '@/hooks/useFocusTrap';

interface LegalPrivacySheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Lightweight Legal & Privacy Sheet (Feature #8):
 * Accessible from both the Login page footer and Settings.
 * Concise, human-readable architecture & disclaimer with zero filler.
 */
export function LegalPrivacySheet({ open, onClose }: LegalPrivacySheetProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, dialogRef, onClose);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Privacy and Legal Information"
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="tour-modal-pop glass-popover w-full max-w-[520px] max-h-[86dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-rule)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <MyCgcLogo size={40} />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[var(--text-ink)] leading-tight">
                Privacy &amp; Legal
              </h2>
              <p className="text-[11px] text-[var(--text-mute)] truncate">
                My CGC · Unofficial Read-Only Companion
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy and legal sheet"
            className="relative w-8 h-8 rounded-full spine-inset border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] shrink-0 before:content-[''] before:absolute before:-inset-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-3.5 text-xs text-[var(--text-secondary)] glass-scrollbar">
          {/* 1. No Database */}
          <div className="spine-inset border border-[var(--border-subtle)] p-3.5 space-y-2">
            <div className="flex items-center gap-2 font-bold text-[var(--text-ink)]">
              <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--status-safe)' }} />
              <span>No Database</span>
            </div>
            <p className="leading-relaxed text-[var(--text-mute)]">
              My CGC has no user database and never logs your Student ID or password. Your
              credentials connect straight to{' '}
              <span className="font-semibold text-[var(--text-ink)]">student.cgc.ac.in</span>{' '}
              over HTTPS only to keep your live portal session signed in.
            </p>
          </div>

          {/* 2. Encrypted Cookie & Local Cache */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="spine-inset border border-[var(--border-subtle)] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[var(--text-ink)]">
                <Lock className="h-3.5 w-3.5 text-[var(--brand-spine)] shrink-0" />
                <span>30-Day Encrypted Cookie</span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-mute)]">
                Your session stays protected inside an encrypted, browser-only cookie for up to 30
                days so you stay signed in—never readable by page scripts or saved in local
                storage. When &ldquo;Keep me signed in&rdquo; is enabled, session credentials are
                stored encrypted (AES-256-GCM) in Redis for up to 30 days solely to refresh expired
                ERP sessions and are deleted immediately when you tap Log Out.
              </p>
            </div>

            <div className="spine-inset border border-[var(--border-subtle)] p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[var(--text-ink)]">
                <HardDrive className="h-3.5 w-3.5 text-[#6F8BFF] shrink-0" />
                <span>On-Device Offline Cache</span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-mute)]">
                Attendance History, Timetable and Exam details are cached locally in
                IndexedDB on your device for instant startup and offline viewing.
              </p>
            </div>
          </div>

          {/* 3. Unofficial Companion Disclaimer */}
          <div className="spine-inset border border-[var(--border-subtle)] p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-[var(--text-ink)]">
              <Building2 className="h-4 w-4 text-[var(--brand-spine)] shrink-0" />
              <span>Unofficial Portal Interface</span>
            </div>
            <p className="leading-relaxed text-[var(--text-mute)]">
              My CGC is an independent student-built UI layer for the CGC University ERP
              Portal and is not officially affiliated with or endorsed by CGC University. All
              Official Submissions, Fee Payments and Formal Records remain governed by{' '}
              <a
                href="https://student.cgc.ac.in"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-semibold text-[var(--brand-text)] hover:underline"
              >
                student.cgc.ac.in
                <ExternalLink className="h-3 w-3" />
              </a>
              .
            </p>
          </div>

          {/* 4. 1-Tap Wipe */}
          <div className="rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 border border-[var(--border-rule)] bg-[var(--bg-paper)]">
            <Trash2 className="h-4 w-4 shrink-0" style={{ color: 'var(--status-safe)' }} />
            <span className="text-[11.5px] text-[var(--text-secondary)] leading-snug">
              Tapping <strong className="text-[var(--text-ink)]">Log out</strong> immediately signs
              you out and clears all cached portal data from this device.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-rule)] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[var(--brand-spine)] text-[#101218] px-5 py-2 text-xs font-bold hover:opacity-90 transition-opacity"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
