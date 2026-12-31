'use client';

import { useEffect, useRef, useState } from 'react';
import {
  LogOut,
  Minus,
  Monitor,
  Moon,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { PortalSnapshot, SubjectSortOrder, ThemeMode, UserSettings } from '@/types/portal';

const GOAL_PRESETS = [75, 80, 85, 90];

const SORT_OPTIONS: { id: Extract<SubjectSortOrder, 'low-high' | 'high-low'>; label: string }[] = [
  { id: 'low-high', label: 'Low–High' },
  { id: 'high-low', label: 'High–Low' },
];

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'auto', label: 'System', icon: Monitor },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'light', label: 'Light', icon: Sun },
];

interface SettingsPanelProps {
  snapshot?: PortalSnapshot;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onOpenLogin?: () => void;
  onLogout: () => void;
  verifyingPortal: boolean;
  verifyMessage: string | null;
  onVerifyPortal: () => void;
  onOpenTour?: () => void;
  onOpenPrivacy?: () => void;
}

export function SettingsPanel({
  settings,
  onUpdateSettings,
  onLogout,
  verifyingPortal,
  verifyMessage,
  onVerifyPortal,
  onOpenTour,
  onOpenPrivacy,
}: SettingsPanelProps) {
  const [goalDraft, setGoalDraft] = useState<string | null>(null);
  const customGoalInput = goalDraft ?? String(settings.attendanceGoal);
  const activeSort: 'low-high' | 'high-low' =
    settings.subjectSort === 'high-low' ? 'high-low' : 'low-high';

  const [confirmLogout, setConfirmLogout] = useState(false);
  const logoutTimerRef = useRef<number | null>(null);

  const clearLogoutTimer = () => {
    if (logoutTimerRef.current !== null) {
      window.clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearLogoutTimer();
    };
  }, []);

  const handleMobileLogoutClick = () => {
    if (confirmLogout) {
      clearLogoutTimer();
      setConfirmLogout(false);
      onLogout();
      return;
    }
    setConfirmLogout(true);
    clearLogoutTimer();
    logoutTimerRef.current = window.setTimeout(() => {
      setConfirmLogout(false);
      logoutTimerRef.current = null;
    }, 3500);
  };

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
          className="goal-input w-[3.4ch] min-w-[36px] bg-transparent text-[16px] lg:text-xs tnum font-extrabold text-[var(--brand-spine)] focus:outline-none text-center"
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

  const renderToggleSwitch = (
    checked: boolean,
    label: string,
    onToggle: () => void,
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-[26px] w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-spine)]/50 ${
        checked
          ? 'bg-[#F08A38] border-[#F08A38]'
          : 'bg-[var(--bg-inset)] border-[var(--border-rule)]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );

  const infoTileCount = (onOpenTour ? 1 : 0) + (onOpenPrivacy ? 1 : 0);

  return (
    <>
      {/* ============================================================
          MOBILE LAYOUT (< 768px / md:hidden)
          5 clean vertical blocks without nested outer wrapper card
          ============================================================ */}
      <div className="md:hidden space-y-3.5">
        {/* Card 1: Attendance Target */}
        <section className="spine-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13px] font-bold text-[var(--text-ink)]">
              Attendance Target
            </div>
            {stepperPill}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setGoalPct(preset)}
                className={`h-9 rounded-full text-xs font-bold tnum border transition-colors ${
                  settings.attendanceGoal === preset
                    ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                {preset}%
              </button>
            ))}
          </div>
        </section>

        {/* Card 2: Merged Preferences */}
        <section className="spine-card p-4 space-y-3.5">
          {/* Row 1: Theme */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold text-[var(--text-ink)] shrink-0">
              Theme
            </span>
            <div
              data-no-tab-swipe
              className="spine-segment max-w-full overflow-x-auto no-scrollbar"
            >
              {THEME_OPTIONS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: id })}
                  className={`spine-seg-btn !px-2.5 !py-1.5 whitespace-nowrap inline-flex items-center gap-1 ${
                    settings.theme === id ? 'active' : ''
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          {/* Row 2: Subject order */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold text-[var(--text-ink)] shrink-0">
              Subject order
            </span>
            <div data-no-tab-swipe className="spine-segment">
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ subjectSort: opt.id })}
                  className={`spine-seg-btn !px-3 !py-1.5 whitespace-nowrap ${
                    activeSort === opt.id ? 'active' : ''
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          {/* Row 3: Today alerts */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-[var(--text-ink)]">
              Today alerts
            </span>
            {renderToggleSwitch(settings.showFeeAlert, 'Today alerts', () =>
              onUpdateSettings({ showFeeAlert: !settings.showFeeAlert }),
            )}
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          {/* Row 4: Auto-sync on open */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-[var(--text-ink)]">
              Auto-sync on open
            </span>
            {renderToggleSwitch(
              settings.autoRefreshOnOpen,
              'Auto-sync on open',
              () =>
                onUpdateSettings({
                  autoRefreshOnOpen: !settings.autoRefreshOnOpen,
                }),
            )}
          </div>
        </section>

        {/* Card 3: Verify Session */}
        <section className="spine-card p-4 space-y-3.5">
          {/* Verify Session */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="text-[13px] font-bold text-[var(--text-ink)]">
                Verify Session
              </div>
              {verifyMessage && (
                <div
                  className="inline-flex items-center gap-1.5 text-xs font-semibold tnum"
                  style={{ color: 'var(--status-safe)' }}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{verifyMessage}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onVerifyPortal}
              disabled={verifyingPortal}
              className="spine-control !rounded-full shrink-0 h-9 px-3.5 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-1.5"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[var(--brand-spine)] ${
                  verifyingPortal ? 'animate-spin' : ''
                }`}
              />
              <span>{verifyingPortal ? 'Verifying…' : 'Verify'}</span>
            </button>
          </div>
        </section>

        {/* Row 4: 2-Up Info Tiles */}
        {infoTileCount > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {onOpenTour && (
              <button
                type="button"
                onClick={onOpenTour}
                className={`spine-card p-3.5 flex items-center gap-2.5 text-left hover:border-[var(--border-strong)] transition-colors ${
                  infoTileCount === 1 ? 'col-span-2' : ''
                }`}
              >
                <span className="h-8 w-8 rounded-[12px] bg-[var(--bg-inset)] shrink-0 flex items-center justify-center text-[var(--brand-spine)]">
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-xs font-bold text-[var(--text-ink)] leading-tight">
                  Feature Tour
                </span>
              </button>
            )}
            {onOpenPrivacy && (
              <button
                type="button"
                onClick={onOpenPrivacy}
                className={`spine-card p-3.5 flex items-center gap-2.5 text-left hover:border-[var(--border-strong)] transition-colors ${
                  infoTileCount === 1 ? 'col-span-2' : ''
                }`}
              >
                <span className="h-8 w-8 rounded-[12px] bg-[var(--bg-inset)] shrink-0 flex items-center justify-center text-[var(--brand-spine)]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-xs font-bold text-[var(--text-ink)] leading-tight">
                  Privacy &amp; Legal
                </span>
              </button>
            )}
          </div>
        )}

        {/* Footer: Full-Width 2-Tap Log Out */}
        <div className="pt-0.5">
          <button
            type="button"
            onClick={handleMobileLogoutClick}
            className="w-full h-11 rounded-full border text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            style={{
              color: 'var(--status-risk)',
              backgroundColor: 'var(--status-risk-bg)',
              borderColor: confirmLogout ? 'var(--status-risk)' : 'var(--border-rule)',
            }}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{confirmLogout ? 'Tap again to confirm Log out' : 'Log out'}</span>
          </button>
        </div>
      </div>

      {/* ============================================================
          DESKTOP LAYOUT (>= 768px / hidden md:block)
          Existing 2-column grid & Keyboard Shortcuts intact
          ============================================================ */}
      <div className="hidden md:block spine-card p-5 sm:p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="spine-inset p-4 sm:p-5 border border-[var(--border-rule)] md:col-span-2">
            <div className="flex flex-row items-center justify-between gap-3">
              <div className="text-sm font-bold text-[var(--text-ink)]">Attendance Target</div>
              <div className="flex items-center gap-2">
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
          </div>

          <div className="spine-inset p-4 border border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-[var(--text-ink)]">Theme</div>
            <div
              data-no-tab-swipe
              className="spine-segment max-w-full overflow-x-auto no-scrollbar"
            >
              {THEME_OPTIONS.map(({ id, label, icon: Icon }) => (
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
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ subjectSort: opt.id })}
                  className={`spine-seg-btn ${activeSort === opt.id ? 'active' : ''}`}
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

          <div className="spine-inset p-4 sm:p-5 border border-[var(--border-rule)] md:col-span-2 space-y-3">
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

        {onOpenTour && (
          <div className="spine-inset p-4 border border-[var(--border-rule)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <PlayCircle className="h-4 w-4 text-[var(--brand-spine)] shrink-0" />
              <div className="text-sm font-bold text-[var(--text-ink)]">Feature Tour</div>
            </div>
            <button
              type="button"
              onClick={onOpenTour}
              className="spine-control shrink-0 min-h-[38px] px-4 py-2 text-xs font-semibold text-[var(--brand-spine)]"
            >
              Start Tour
            </button>
          </div>
        )}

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

        <div className="pt-4 border-t border-[var(--border-rule)] flex items-center justify-end">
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
    </>
  );
}
