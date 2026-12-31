'use client';

import { useState } from 'react';
import {
  LogOut,
  Minus,
  Monitor,
  Moon,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { PortalSnapshot, SubjectSortOrder, ThemeMode, UserSettings } from '@/types/portal';

const GOAL_PRESETS = [75, 80, 85, 90] as const;

const SORT_OPTIONS: { id: Extract<SubjectSortOrder, 'low-high' | 'high-low'>; label: string }[] = [
  { id: 'low-high', label: 'Low–High' },
  { id: 'high-low', label: 'High–Low' },
];

const THEME_OPTIONS: { id: ThemeMode; label: string }[] = [
  { id: 'auto', label: 'System' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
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
  const [loggingOut, setLoggingOut] = useState(false);

  const customGoalInput = goalDraft ?? String(settings.attendanceGoal);
  const activeSort: 'low-high' | 'high-low' =
    settings.subjectSort === 'high-low' ? 'high-low' : 'low-high';

  const verifyOk = Boolean(verifyMessage && /^verified/i.test(verifyMessage));
  const verifyDemo = Boolean(verifyMessage && /^demo/i.test(verifyMessage));
  const verifyError = Boolean(verifyMessage && !verifyOk && !verifyDemo);

  const setGoalPct = (val: number) => {
    const clamped = Math.min(100, Math.max(30, Math.round(val)));
    setGoalDraft(null);
    onUpdateSettings({ attendanceGoal: clamped });
  };

  const handleOneTapLogout = () => {
    if (loggingOut) return;
    setLoggingOut(true);
    onLogout();
  };

  const renderThemeIcon = (id: ThemeMode) => {
    if (id === 'auto') {
      return (
        <>
          <Smartphone className="h-3 w-3 shrink-0 lg:hidden" aria-hidden="true" />
          <Monitor className="hidden h-3 w-3 shrink-0 lg:inline" aria-hidden="true" />
        </>
      );
    }
    if (id === 'dark') {
      return <Moon className="h-3 w-3 shrink-0" aria-hidden="true" />;
    }
    return <Sun className="h-3 w-3 shrink-0" aria-hidden="true" />;
  };

  const stepperPill = (
    <div
      data-no-tab-swipe
      className="inline-flex items-center gap-0.5 h-8 px-1 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] shrink-0 whitespace-nowrap"
    >
      <button
        type="button"
        onClick={() => setGoalPct(settings.attendanceGoal - 1)}
        disabled={settings.attendanceGoal <= 30}
        aria-label="Decrease target percentage"
        className="relative h-6 w-6 rounded-full flex items-center justify-center text-[var(--text-ink)] hover:bg-[var(--bg-paper)] disabled:opacity-35 transition-colors shrink-0 cursor-pointer before:content-[''] before:absolute before:-inset-y-2 before:-inset-x-1"
      >
        <Minus className="h-3 w-3" aria-hidden="true" />
      </button>

      <label className="inline-flex items-center justify-center rounded-full bg-[var(--brand-soft)] h-6 w-[46px] text-xs font-extrabold tnum cursor-text shrink-0 whitespace-nowrap">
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
          style={{ width: `${Math.min(3, Math.max(2, customGoalInput.length))}ch` }}
          className="goal-input min-w-0 bg-transparent text-[16px] lg:text-xs tnum font-extrabold text-[var(--brand-text)] focus:outline-none text-right"
        />
        <span className="text-xs font-extrabold text-[var(--brand-text)] shrink-0">%</span>
      </label>

      <button
        type="button"
        onClick={() => setGoalPct(settings.attendanceGoal + 1)}
        disabled={settings.attendanceGoal >= 100}
        aria-label="Increase target percentage"
        className="relative h-6 w-6 rounded-full flex items-center justify-center text-[var(--text-ink)] hover:bg-[var(--bg-paper)] disabled:opacity-35 transition-colors shrink-0 cursor-pointer before:content-[''] before:absolute before:-inset-y-2 before:-inset-x-1"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );

  const themeSegmentedPill = (
    <div
      data-no-tab-swipe
      role="group"
      aria-label="Theme mode"
      className="inline-grid grid-cols-[78px_62px_62px] sm:grid-cols-[84px_66px_66px] h-8 p-[3px] rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] items-center shrink-0"
    >
      {THEME_OPTIONS.map(({ id, label }) => {
        const active = settings.theme === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onUpdateSettings({ theme: id })}
            className={`h-full w-full rounded-full text-[11.5px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? 'bg-[var(--brand-spine)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-ink)]'
            }`}
          >
            {renderThemeIcon(id)}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );

  const sortSegmentedPill = (
    <div
      data-no-tab-swipe
      role="group"
      aria-label="Subject order"
      className="inline-grid grid-cols-2 w-[168px] h-8 p-[3px] rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] items-center shrink-0"
    >
      {SORT_OPTIONS.map((opt) => {
        const active = activeSort === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onUpdateSettings({ subjectSort: opt.id })}
            className={`h-full w-full rounded-full text-[11.5px] font-bold inline-flex items-center justify-center whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? 'bg-[var(--brand-spine)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-ink)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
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

  const verifyPillButton = (
    <button
      type="button"
      onClick={onVerifyPortal}
      disabled={verifyingPortal}
      title={verifyMessage ?? undefined}
      aria-label={verifyMessage ? `Verify session (${verifyMessage})` : 'Verify session'}
      className={`h-8 min-w-[96px] rounded-full px-3 border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-70 ${
        verifyOk
          ? 'bg-[var(--status-safe-bg)] border-[var(--status-safe)]/30 text-[var(--status-safe)]'
          : verifyError
            ? 'bg-red-500/10 border-red-500/25 text-red-600 dark:text-red-400'
            : 'spine-control text-[var(--text-ink)]'
      }`}
    >
      {verifyOk && !verifyingPortal ? (
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <RefreshCw
          className={`h-3.5 w-3.5 shrink-0 ${
            verifyError ? 'text-current' : 'text-[var(--brand-spine)]'
          } ${verifyingPortal ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
      )}
      <span>
        {verifyingPortal
          ? 'Checking…'
          : verifyOk
            ? 'Verified'
            : verifyDemo
              ? 'Demo'
              : verifyError
                ? 'Retry'
                : 'Verify'}
      </span>
    </button>
  );

  const logoutPillButton = (
    <button
      type="button"
      onClick={handleOneTapLogout}
      disabled={loggingOut}
      aria-label="Log out"
      className="h-8 min-w-[92px] rounded-full px-3 bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-red-500/15 transition-colors cursor-pointer disabled:opacity-60"
    >
      <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{loggingOut ? 'Exiting…' : 'Log Out'}</span>
    </button>
  );

  const infoTileCount = (onOpenTour ? 1 : 0) + (onOpenPrivacy ? 1 : 0);

  return (
    <>
      <span className="sr-only" aria-live="polite">
        {verifyMessage ?? ''}
      </span>

      {/* ============================================================
          MOBILE / PORTRAIT TABLET LAYOUT (< lg)
          Fixed uniform gap stack (zero 100dvh / justify-between jitter)
          ============================================================ */}
      <div className="lg:hidden flex flex-col gap-3">
        {/* Card 1: Attendance Target */}
        <section className="spine-card p-3.5 space-y-2.5">
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <div className="text-[13px] font-bold text-[var(--text-ink)]">
              Attendance Target
            </div>
            {stepperPill}
          </div>

          <div className="grid grid-cols-4 gap-2">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={settings.attendanceGoal === preset}
                onClick={() => setGoalPct(preset)}
                className={`h-8 rounded-full text-xs font-bold tnum border transition-colors cursor-pointer ${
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

        {/* Card 2: Preferences */}
        <section className="spine-card p-3.5 space-y-2.5">
          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold text-[var(--text-ink)] shrink-0">
              Theme
            </span>
            {themeSegmentedPill}
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          <div className="min-h-[36px] flex items-center justify-between gap-2">
            <span className="text-[13px] font-bold text-[var(--text-ink)] shrink-0">
              Subject order
            </span>
            {sortSegmentedPill}
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          <div className="min-h-[36px] flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-[var(--text-ink)]">
              Today alerts
            </span>
            {renderToggleSwitch(settings.showFeeAlert, 'Today alerts', () =>
              onUpdateSettings({ showFeeAlert: !settings.showFeeAlert }),
            )}
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          <div className="min-h-[36px] flex items-center justify-between gap-3">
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

        {/* Card 3: Combined Session / Account (P1 — One-tap Log Out) */}
        <section className="spine-card p-3.5 space-y-2.5">
          <div className="min-h-[36px] flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-[var(--text-ink)]">
              Verify Session
            </span>
            {verifyPillButton}
          </div>

          <div className="h-px bg-[var(--border-subtle)]" />

          <div className="min-h-[36px] flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-[var(--text-secondary)]">
              Account
            </span>
            {logoutPillButton}
          </div>
        </section>

        {/* Row 4: 2-Up Info Tiles */}
        {infoTileCount > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {onOpenTour && (
              <button
                type="button"
                onClick={onOpenTour}
                className={`spine-card p-3.5 flex items-center gap-2.5 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer ${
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
                className={`spine-card p-3.5 flex items-center gap-2.5 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer ${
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
      </div>

      {/* ============================================================
          DESKTOP LAYOUT (lg+)
          2-column grid, fixed non-shifting pills, unified Session / Account
          ============================================================ */}
      <div className="hidden lg:block spine-card p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-2 gap-3.5">
          <div className="spine-inset p-3.5 border border-[var(--border-rule)] col-span-2">
            <div className="min-h-[36px] flex flex-row items-center justify-between gap-3">
              <div className="text-sm font-bold text-[var(--text-ink)]">Attendance Target</div>
              <div className="flex items-center gap-2">
                <div className="grid grid-cols-4 gap-1.5 w-[216px]">
                  {GOAL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={settings.attendanceGoal === preset}
                      onClick={() => setGoalPct(preset)}
                      className={`h-8 rounded-full text-xs font-bold tnum border transition-colors cursor-pointer ${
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

          <div className="spine-inset p-3.5 border border-[var(--border-rule)] min-h-[36px] flex items-center justify-between gap-3">
            <div className="text-sm font-bold text-[var(--text-ink)]">Theme</div>
            {themeSegmentedPill}
          </div>

          <div className="spine-inset p-3.5 border border-[var(--border-rule)] min-h-[36px] flex items-center justify-between gap-3">
            <div className="text-sm font-bold text-[var(--text-ink)]">Subject order</div>
            {sortSegmentedPill}
          </div>

          <div className="spine-inset p-3.5 border border-[var(--border-rule)] min-h-[36px] flex items-center justify-between gap-3">
            <div className="text-sm font-bold text-[var(--text-ink)]">Today alerts</div>
            {renderToggleSwitch(settings.showFeeAlert, 'Today alerts', () =>
              onUpdateSettings({ showFeeAlert: !settings.showFeeAlert }),
            )}
          </div>

          <div className="spine-inset p-3.5 border border-[var(--border-rule)] min-h-[36px] flex items-center justify-between gap-3">
            <div className="text-sm font-bold text-[var(--text-ink)]">Auto-sync on open</div>
            {renderToggleSwitch(
              settings.autoRefreshOnOpen,
              'Auto-sync on open',
              () =>
                onUpdateSettings({
                  autoRefreshOnOpen: !settings.autoRefreshOnOpen,
                }),
            )}
          </div>

          <div className="spine-inset p-3.5 sm:p-4 border border-[var(--border-rule)] col-span-2 space-y-3">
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

          {/* Combined Session / Account card (P1) */}
          <div className="spine-inset p-3.5 border border-[var(--border-rule)] col-span-2 space-y-2.5">
            <div className="min-h-[36px] flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-[var(--text-ink)]">Verify Session</div>
              {verifyPillButton}
            </div>

            <div className="h-px bg-[var(--border-subtle)]" />

            <div className="min-h-[36px] flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-[var(--text-secondary)]">Account</div>
              {logoutPillButton}
            </div>
          </div>
        </div>

        {infoTileCount > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {onOpenTour && (
              <div
                className={`spine-inset p-3.5 border border-[var(--border-rule)] min-h-[36px] flex items-center justify-between gap-3 ${
                  infoTileCount === 1 ? 'col-span-2' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <PlayCircle className="h-4 w-4 text-[var(--brand-spine)] shrink-0" aria-hidden="true" />
                  <div className="text-sm font-bold text-[var(--text-ink)]">Feature Tour</div>
                </div>
                <button
                  type="button"
                  onClick={onOpenTour}
                  className="spine-control shrink-0 h-8 min-w-[96px] px-3 text-xs font-semibold text-[var(--brand-text)] inline-flex items-center justify-center cursor-pointer"
                >
                  Start Tour
                </button>
              </div>
            )}

            {onOpenPrivacy && (
              <div
                className={`spine-inset p-3.5 border border-[var(--border-rule)] min-h-[36px] flex items-center justify-between gap-3 ${
                  infoTileCount === 1 ? 'col-span-2' : ''
                }`}
              >
                <div className="text-sm font-bold text-[var(--text-ink)]">Privacy &amp; Legal</div>
                <button
                  type="button"
                  onClick={onOpenPrivacy}
                  className="spine-control shrink-0 h-8 min-w-[96px] px-3 text-xs font-semibold text-[var(--brand-text)] inline-flex items-center justify-center cursor-pointer"
                >
                  View Details
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
