'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  LogOut,
  Minus,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { SubjectSortOrder, ThemeMode, UserSettings } from '@/types/portal';

const GOAL_PRESETS = [75, 80, 85, 90];

interface SettingsPanelProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  verifyingPortal: boolean;
  verifyMessage: string | null;
  onVerifyPortal: () => void;
  onOpenPrivacy?: () => void;
}

export function SettingsPanel({
  settings,
  onUpdateSettings,
  onOpenLogin,
  onLogout,
  verifyingPortal,
  verifyMessage,
  onVerifyPortal,
  onOpenPrivacy,
}: SettingsPanelProps) {
  const [goalDraft, setGoalDraft] = useState<string | null>(null);
  const customGoalInput = goalDraft ?? String(settings.attendanceGoal);

  const setGoalPct = (val: number) => {
    const clamped = Math.min(100, Math.max(30, Math.round(val)));
    setGoalDraft(null);
    onUpdateSettings({ attendanceGoal: clamped });
  };

  const stepperPill = (
    <div
      data-no-tab-swipe
      className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-paper)] border border-[var(--border-subtle)] p-1 shrink-0 whitespace-nowrap"
    >
      <button
        type="button"
        onClick={() => setGoalPct(settings.attendanceGoal - 1)}
        disabled={settings.attendanceGoal <= 30}
        aria-label="Decrease target percentage"
        className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-ink)] hover:bg-[var(--bg-inset)] disabled:opacity-35 transition-colors shrink-0"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <label className="inline-flex items-center justify-center rounded-full bg-[var(--brand-soft)] min-w-[64px] px-3 py-1 cursor-text shrink-0 whitespace-nowrap">
        <input
          type="number"
          min={30}
          max={100}
          value={customGoalInput}
          onChange={(e) => {
            setGoalDraft(e.target.value);
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n >= 30 && n <= 100) {
              onUpdateSettings({ attendanceGoal: Math.round(n) });
            }
          }}
          onBlur={() => setGoalPct(Number(customGoalInput) || settings.attendanceGoal)}
          aria-label="Custom goal percentage"
          className="goal-input w-[3.4ch] min-w-[36px] bg-transparent text-xs tnum font-extrabold text-[var(--brand-spine)] focus:outline-none text-center"
        />
        <span className="text-xs font-extrabold text-[var(--brand-spine)] shrink-0">%</span>
      </label>

      <button
        type="button"
        onClick={() => setGoalPct(settings.attendanceGoal + 1)}
        disabled={settings.attendanceGoal >= 100}
        aria-label="Increase target percentage"
        className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-ink)] hover:bg-[var(--bg-inset)] disabled:opacity-35 transition-colors shrink-0"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  return (
    <div className="spine-card p-5 sm:p-6 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="spine-inset p-4 sm:p-5 border border-[var(--border-rule)] space-y-4 md:space-y-0 md:col-span-2">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[var(--text-ink)]">Attendance Target</div>
              <div className="md:hidden">{stepperPill}</div>
            </div>

            <div className="hidden md:flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                {GOAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGoalPct(preset)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold tnum border transition-colors ${
                      settings.attendanceGoal === preset
                        ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                        : 'bg-[var(--bg-paper)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
              {stepperPill}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 md:hidden">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setGoalPct(preset)}
                className={`min-h-[40px] rounded-full text-xs font-bold tnum border transition-colors ${
                  settings.attendanceGoal === preset
                    ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                    : 'bg-[var(--bg-paper)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                {preset}%
              </button>
            ))}
          </div>
        </div>

        <div className="spine-inset p-4 border border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-[var(--text-ink)]">Theme</div>
          <div
            data-no-tab-swipe
            className="spine-segment max-w-full overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'auto', label: 'System', icon: Monitor },
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
              ] as { id: ThemeMode; label: string; icon: typeof Sun }[]
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ theme: id })}
                className={`spine-seg-btn inline-flex items-center gap-1 ${
                  settings.theme === id ? 'active' : ''
                }`}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="spine-inset p-4 border border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-[var(--text-ink)]">Subject order</div>
          <div
            data-no-tab-swipe
            className="spine-segment max-w-full overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'default', label: 'At risk' },
                { id: 'low-high', label: 'Low-high' },
                { id: 'high-low', label: 'High-low' },
              ] as { id: SubjectSortOrder; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ subjectSort: opt.id })}
                className={`spine-seg-btn ${settings.subjectSort === opt.id ? 'active' : ''}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label className="spine-inset p-4 border border-[var(--border-rule)] flex items-center justify-between gap-3 cursor-pointer">
          <div className="text-sm font-bold text-[var(--text-ink)]">Today alerts</div>
          <input
            type="checkbox"
            checked={settings.showFeeAlert}
            onChange={(e) => onUpdateSettings({ showFeeAlert: e.target.checked })}
            className="h-5 w-5 accent-[var(--brand-spine)] rounded"
          />
        </label>

        <label className="spine-inset p-4 border border-[var(--border-rule)] flex items-center justify-between gap-3 cursor-pointer">
          <div className="text-sm font-bold text-[var(--text-ink)]">Auto-sync on open</div>
          <input
            type="checkbox"
            checked={settings.autoRefreshOnOpen}
            onChange={(e) => onUpdateSettings({ autoRefreshOnOpen: e.target.checked })}
            className="h-5 w-5 accent-[var(--brand-spine)] rounded"
          />
        </label>

        <div className="spine-inset p-4 border border-[var(--border-rule)] md:col-span-2 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="text-sm font-bold text-[var(--text-ink)]">Verify Session</div>
            {verifyMessage && (
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold tnum"
                style={{ color: 'var(--status-safe)' }}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>{verifyMessage}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onVerifyPortal}
            disabled={verifyingPortal}
            className="spine-control shrink-0 min-h-[38px] px-4 py-2 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-2"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--brand-spine)] ${verifyingPortal ? 'animate-spin' : ''}`}
            />
            <span>{verifyingPortal ? 'Verifying…' : 'Verify'}</span>
          </button>
        </div>

        <div className="hidden md:block spine-inset p-4 sm:p-5 border border-[var(--border-rule)] md:col-span-2 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-[var(--text-ink)]">Keyboard Shortcuts</div>
            <span className="rounded-full bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-mute)]">
              Desktop navigation
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {[
              { keys: '1 – 8', label: 'Workspace pages' },
              { keys: '9 / 0', label: 'Profile / Settings' },
              { keys: '⌘K', label: 'Quick Jump' },
              { keys: '[', label: 'Toggle sidebar' },
              { keys: 'R', label: 'Sync portal' },
              { keys: 'T', label: 'Cycle theme' },
              { keys: 'Esc', label: 'Close modal' },
            ].map((item) => (
              <div
                key={item.keys}
                className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-3 py-2"
              >
                <span className="text-[var(--text-secondary)] truncate">{item.label}</span>
                <kbd className="shrink-0 rounded-md bg-[var(--bg-inset)] border border-[var(--border-rule)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--text-ink)]">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </div>

      {onOpenPrivacy && (
        <div className="spine-inset p-4 border border-[var(--border-rule)] flex items-center justify-between gap-3">
          <div className="text-sm font-bold text-[var(--text-ink)]">Privacy &amp; Legal</div>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="spine-control shrink-0 min-h-[38px] px-4 py-2 text-xs font-semibold text-[var(--brand-spine)]"
          >
            View Details
          </button>
        </div>
      )}

      <div className="pt-4 border-t border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[var(--text-mute)]">
          <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--status-safe)' }} />
          Local device cache only
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenLogin}
            className="spine-control !rounded-full px-4 py-2 text-xs font-semibold text-[var(--text-ink)] min-h-[38px]"
          >
            Switch account
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-full border border-[var(--border-rule)] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[38px]"
            style={{ color: 'var(--status-risk)', backgroundColor: 'var(--status-risk-bg)' }}
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}
