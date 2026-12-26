'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { MyCgcLogo } from '@/components/Logo';
import { applyDocumentTheme } from '@/lib/theme';
import {
  loadCachedSnapshot,
  loadPersistentSemesterArchives,
  loadRememberedStudentId,
  loadSettings,
  saveCachedDateLogs,
  saveCachedSnapshot,
  saveLastFullSyncAt,
  saveLastSyncMode,
  saveRememberedStudentId,
  saveSemesterArchives,
} from '@/lib/storage';
import type { PortalSnapshot, ThemeMode } from '@/types/portal';

const TourModal = dynamic(
  () => import('@/components/TourModal').then((m) => m.TourModal),
  { ssr: false },
);
const LegalPrivacySheet = dynamic(
  () =>
    import('@/components/LegalPrivacySheet').then((m) => m.LegalPrivacySheet),
  { ssr: false },
);

type AuthPhase = 'idle' | 'signing' | 'success';

/**
 * Clean Login Page (/login):
 * - Mobile (< 768px): Full-screen ambient hero + edge-to-edge bottom sheet with error shake & Loading A shimmer
 * - Desktop (>= 768px): Centered spine-card layout preserved unchanged
 */
export default function ErpLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('auto');
  const [authPhase, setAuthPhase] = useState<AuthPhase>('idle');
  const [isShaking, setIsShaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const redirectTimerRef = useRef<number | null>(null);
  const shakeRafRef = useRef<number | null>(null);

  const isBusy = authPhase !== 'idle';
  const hasError = Boolean(error);

  const triggerShake = () => {
    if (shakeRafRef.current !== null) {
      window.cancelAnimationFrame(shakeRafRef.current);
      shakeRafRef.current = null;
    }
    setIsShaking(false);
    shakeRafRef.current = window.requestAnimationFrame(() => {
      setIsShaking(true);
      shakeRafRef.current = null;
    });
  };

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }
      if (shakeRafRef.current !== null) {
        window.cancelAnimationFrame(shakeRafRef.current);
        shakeRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    document.title = 'My CGC - Sign In';
    const params = new URLSearchParams(window.location.search);
    const skipAutoRedirect = params.has('switch') || params.has('reauth');

    const rememberedId = loadRememberedStudentId();
    const s = loadSettings();

    void loadCachedSnapshot().then(async (snap) => {
      if (rememberedId) {
        setUsername(rememberedId);
      }
      setTheme(s.theme);

      if (!skipAutoRedirect && snap?.mode === 'live' && s.autoRefreshOnOpen) {
        const res = await fetch('/api/portal/verify', {
          method: 'GET',
          credentials: 'same-origin',
        }).catch(() => null);
        if (res?.ok) {
          router.replace('/');
        }
      }
    });
  }, [router]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      applyDocumentTheme(dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const enterDemoMode = () => {
    try {
      sessionStorage.setItem('my_cgc_demo_mode', '1');
    } catch {
      // Ignore sessionStorage restriction
    }
    router.push('/?demo=1');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    const id = username.trim();
    if (!id || !password) {
      setError('Please enter both your Student ID and password.');
      triggerShake();
      return;
    }

    setError(null);
    setAuthPhase('signing');

    try {
      const res = await fetch('/api/portal/sync', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: id, password, remember }),
      });
      const data = (await res.json()) as {
        snapshot?: PortalSnapshot;
        error?: string;
      };
      if (!res.ok || !data.snapshot) {
        throw new Error(data.error || 'Invalid CGC Student ID or password.');
      }

      const studentId = data.snapshot.identity.studentId || id;
      const persistedArchives = await loadPersistentSemesterArchives(studentId);
      const mergedArchives = {
        ...persistedArchives,
        ...(data.snapshot.semesterArchives ?? {}),
      };
      const hasArchives = Object.keys(mergedArchives).length > 0;
      const snapWithArchives: PortalSnapshot = hasArchives
        ? { ...data.snapshot, semesterArchives: mergedArchives }
        : data.snapshot;

      saveRememberedStudentId(remember ? id : null);
      if (hasArchives) {
        await saveSemesterArchives(mergedArchives);
      }
      await saveCachedDateLogs(snapWithArchives.dateLogs);
      await saveCachedSnapshot(snapWithArchives);
      saveLastFullSyncAt(snapWithArchives.syncedAt);
      saveLastSyncMode('full');
      try {
        sessionStorage.removeItem('my_cgc_demo_mode');
        sessionStorage.setItem('my_cgc_just_logged_in', '1');
      } catch {
        // Ignore sessionStorage restriction
      }

      setAuthPhase('success');
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
      redirectTimerRef.current = window.setTimeout(() => {
        redirectTimerRef.current = null;
        router.replace('/');
      }, 500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Invalid CGC Student ID or password.',
      );
      setAuthPhase('idle');
      triggerShake();
    }
  };

  return (
    <div className="min-h-dvh relative bg-[var(--bg-ground)]">
      {/* Uniform Minimal Dotted-Square Pattern */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="tab-pattern-overlay" />
      </div>

      {/* ============================================================
          MOBILE LAYOUT (< 768px / md:hidden)
          Full-screen ambient hero + edge-to-edge bottom sheet
          ============================================================ */}
      <div className="flex md:hidden min-h-dvh flex-col relative z-10">
        <div
          className="pointer-events-none fixed inset-0 z-0 login-hero-glow"
          aria-hidden="true"
        />

        {/* Top Ambient Zone */}
        <div className="relative flex-1 flex flex-col justify-between pb-7">
          <header className="relative z-10 px-6 pt-[max(1.25rem,env(safe-area-inset-top,0px))] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <MyCgcLogo size={38} />
              <span className="font-display text-base font-extrabold text-[var(--text-ink)]">
                My <span className="font-semibold opacity-70">CGC</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="text-xs font-semibold text-[var(--text-mute)] hover:text-[var(--brand-spine)] transition-colors"
            >
              Privacy
            </button>
          </header>

          <div className="relative z-10 px-6 pt-10 space-y-1.5">
            <h1 className="font-display text-[28px] font-extrabold text-[var(--text-ink)] leading-tight">
              Welcome to My CGC
            </h1>
            <p className="text-[13.5px] text-[var(--text-mute)] leading-snug">
              Sign in with your CGC ERP credentials.
            </p>
          </div>
        </div>

        {/* Edge-to-Edge Bottom Sheet */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="relative z-10 rounded-t-[32px] border-t border-[var(--border-rule)] bg-[var(--bg-paper-solid)] dark:bg-[#131824] px-6 pt-5 pb-[max(1.75rem,env(safe-area-inset-bottom,0px))] space-y-4 shadow-[0_-14px_40px_-14px_rgba(0,0,0,0.22)] dark:shadow-[0_-14px_40px_-14px_rgba(0,0,0,0.45)]"
        >
          <div
            className="mx-auto w-10 h-1 rounded-full bg-[var(--border-strong)] opacity-50 mb-1"
            aria-hidden="true"
          />

          {/* Credential Section (V1 credential skeleton shimmer) */}
          {isBusy ? (
            <div className="space-y-3.5" aria-busy={authPhase === 'signing'}>
              <div>
                <div className="mb-1.5 pl-1 text-xs font-semibold text-[var(--text-mute)]">
                  Student ID
                </div>
                <div
                  className={
                    authPhase === 'signing'
                      ? 'cred-skel-v1 h-[50px] w-full flex items-center gap-3 px-4'
                      : 'h-[50px] w-full rounded-[18px] border-[1.5px] border-[var(--border-rule)] bg-[var(--bg-inset)] flex items-center gap-3 px-4'
                  }
                >
                  <div className="h-4 w-4 rounded-full bg-slate-900/15 dark:bg-white/15 shrink-0" />
                  <div className="h-2.5 w-2/5 rounded-full bg-slate-900/15 dark:bg-white/15" />
                </div>
              </div>
              <div>
                <div className="mb-1.5 pl-1 text-xs font-semibold text-[var(--text-mute)]">
                  Password
                </div>
                <div
                  className={
                    authPhase === 'signing'
                      ? 'cred-skel-v1 h-[50px] w-full flex items-center gap-3 px-4'
                      : 'h-[50px] w-full rounded-[18px] border-[1.5px] border-[var(--border-rule)] bg-[var(--bg-inset)] flex items-center gap-3 px-4'
                  }
                >
                  <div className="h-4 w-4 rounded-full bg-slate-900/15 dark:bg-white/15 shrink-0" />
                  <div className="h-2.5 w-3/5 rounded-full bg-slate-900/15 dark:bg-white/15" />
                </div>
              </div>
            </div>
          ) : (
            <div
              className={`space-y-3.5 ${isShaking ? 'animate-cred-shake' : ''}`}
              onAnimationEnd={() => setIsShaking(false)}
            >
              <div>
                <label
                  htmlFor="erp-username-mobile"
                  className={`mb-1.5 block pl-1 text-xs font-semibold transition-colors ${
                    hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Student ID
                </label>
                <div
                  className={`h-[50px] px-4 rounded-[18px] border-[1.5px] flex items-center gap-3 transition-[border-color,box-shadow,background-color] duration-150 ${
                    hasError
                      ? 'border-[var(--status-risk)] bg-[var(--status-risk-bg)] ring-[3px] ring-[var(--status-risk)]/20'
                      : 'bg-[var(--bg-inset)] border-[var(--border-rule)] focus-within:border-[var(--brand-spine)] focus-within:ring-[3px] focus-within:ring-[var(--brand-spine)]/20'
                  }`}
                >
                  <User
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-mute)]'
                    }`}
                  />
                  <input
                    id="erp-username-mobile"
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter your CGC ID"
                    autoComplete="username"
                    className="w-full bg-transparent text-[16px] text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="erp-password-mobile"
                  className={`mb-1.5 block pl-1 text-xs font-semibold transition-colors ${
                    hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Password
                </label>
                <div
                  className={`h-[50px] px-4 rounded-[18px] border-[1.5px] flex items-center gap-3 transition-[border-color,box-shadow,background-color] duration-150 ${
                    hasError
                      ? 'border-[var(--status-risk)] bg-[var(--status-risk-bg)] ring-[3px] ring-[var(--status-risk)]/20'
                      : 'bg-[var(--bg-inset)] border-[var(--border-rule)] focus-within:border-[var(--brand-spine)] focus-within:ring-[3px] focus-within:ring-[var(--brand-spine)]/20'
                  }`}
                >
                  <Lock
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-mute)]'
                    }`}
                  />
                  <input
                    id="erp-password-mobile"
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter ERP password"
                    autoComplete="current-password"
                    className="w-full bg-transparent text-[16px] text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="text-[var(--text-mute)] hover:text-[var(--text-ink)] p-1"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="animate-error-in flex items-center gap-2 pl-1 pt-2 text-xs font-semibold text-[var(--status-risk)]"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{error}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Keep me signed in row */}
          <div
            className={`flex items-center justify-between px-1 pt-0.5 transition-opacity duration-200 ${
              isBusy ? 'opacity-55 pointer-events-none' : ''
            }`}
          >
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Keep me signed in
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={remember}
              aria-label="Keep me signed in"
              onClick={() => setRemember((v) => !v)}
              className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-spine)]/50 ${
                remember
                  ? 'bg-[var(--brand-spine)] border-[var(--brand-spine)]'
                  : 'bg-[var(--bg-inset)] border-[var(--border-rule)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  remember ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>

          {/* Primary Sign-In Pill */}
          <button
            type="submit"
            disabled={isBusy}
            className={`w-full h-[52px] rounded-full text-[15px] font-bold inline-flex items-center justify-center gap-2 transition-all duration-200 disabled:cursor-default ${
              authPhase === 'success'
                ? 'bg-[#22C55E] text-[#0B0E16] shadow-[0_10px_24px_-6px_rgba(34,197,94,0.45)]'
                : 'bg-[var(--brand-spine)] text-[#101218] shadow-[0_10px_24px_-6px_rgba(240,138,56,0.55)] hover:opacity-95'
            }`}
          >
            {authPhase === 'signing' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in…</span>
              </>
            ) : authPhase === 'success' ? (
              <>
                <Check className="h-4 w-4 stroke-[2.8]" />
                <span>Signed in</span>
              </>
            ) : (
              <>
                <span>Sign in</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          {/* Secondary Actions Row */}
          <div
            className={`grid grid-cols-2 gap-2.5 transition-opacity duration-200 ${
              isBusy ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <button
              type="button"
              onClick={enterDemoMode}
              className="spine-control h-11 !rounded-full px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-ink)] inline-flex items-center justify-center gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--brand-spine)] shrink-0" />
              <span>Live Demo</span>
            </button>
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="spine-control h-11 !rounded-full px-3 text-xs font-bold text-[var(--brand-spine)] inline-flex items-center justify-center gap-1.5"
            >
              <PlayCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Start Tour</span>
            </button>
          </div>

          {/* Minimal Trust Footer */}
          <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-mute)]">
            <ShieldCheck
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--status-safe)' }}
            />
            <span>Encrypted on device · Connects straight to CGC</span>
          </div>
        </form>
      </div>

      {/* ============================================================
          DESKTOP LAYOUT (>= 768px / hidden md:flex)
          Existing centered spine-card layout preserved intact
          ============================================================ */}
      <div className="hidden md:flex min-h-dvh flex-col justify-center px-6 login-safe-frame">
        <main className="relative z-10 mx-auto w-full max-w-md py-6">
          <div className="spine-card p-8 space-y-5">
            {/* Brand Header (Option 2: Clean Logo + Name + Full Description) */}
            <div className="flex items-center gap-3.5">
              <MyCgcLogo size={60} />
              <div className="min-w-0 flex-1 space-y-0.5">
                <h1 className="font-display text-xl font-bold text-[var(--text-ink)] leading-tight">
                  <span className="font-extrabold">My</span>{' '}
                  <span className="font-semibold opacity-75">CGC</span>
                </h1>
                <p className="text-[11.5px] text-[var(--text-mute)] leading-snug">
                  A faster and cleaner UI built on top of the CGC ERP Portal.
                </p>
              </div>
            </div>

            {isBusy ? (
              <div className="space-y-4 py-2" aria-busy={authPhase === 'signing'}>
                <div className="spine-inset p-4 border border-[var(--border-rule)] space-y-3">
                  <div className="text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-2">
                    {authPhase === 'success' ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5"
                          style={{ color: 'var(--status-safe)' }}
                        />
                        <span>Signed in</span>
                      </>
                    ) : (
                      <span>Signing in…</span>
                    )}
                  </div>
                  <div
                    className={`h-3 w-4/5 rounded-full ${
                      authPhase === 'signing' ? 'skeleton-block' : 'bg-[var(--bg-inset)]'
                    }`}
                  />
                  <div
                    className={`h-3 w-3/5 rounded-full ${
                      authPhase === 'signing' ? 'skeleton-block' : 'bg-[var(--bg-inset)]'
                    }`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className={`h-16 rounded-[18px] ${
                      authPhase === 'signing' ? 'skeleton-block' : 'bg-[var(--bg-inset)]'
                    }`}
                  />
                  <div
                    className={`h-16 rounded-[18px] ${
                      authPhase === 'signing' ? 'skeleton-block' : 'bg-[var(--bg-inset)]'
                    }`}
                  />
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div
                  className={`space-y-4 ${isShaking ? 'animate-cred-shake' : ''}`}
                  onAnimationEnd={() => setIsShaking(false)}
                >
                  <div>
                    <label
                      htmlFor="erp-username"
                      className={`mb-1.5 block text-xs font-semibold ${
                        hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Student ID
                    </label>
                    <div
                      className={`spine-inset border flex items-center gap-2.5 px-3.5 py-2.5 transition-colors ${
                        hasError
                          ? 'border-[var(--status-risk)] bg-[var(--status-risk-bg)] ring-2 ring-[var(--status-risk)]/20'
                          : 'border-[var(--border-rule)] focus-within:border-[var(--brand-spine)] focus-within:ring-2 focus-within:ring-[var(--brand-spine)]/25'
                      }`}
                    >
                      <User
                        className={`h-4 w-4 shrink-0 ${
                          hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-mute)]'
                        }`}
                      />
                      <input
                        id="erp-username"
                        type="text"
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Enter your CGC ID"
                        autoComplete="username"
                        className="w-full bg-transparent text-[16px] lg:text-sm text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="erp-password"
                      className={`mb-1.5 block text-xs font-semibold ${
                        hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Password
                    </label>
                    <div
                      className={`spine-inset border flex items-center gap-2.5 px-3.5 py-2.5 transition-colors ${
                        hasError
                          ? 'border-[var(--status-risk)] bg-[var(--status-risk-bg)] ring-2 ring-[var(--status-risk)]/20'
                          : 'border-[var(--border-rule)] focus-within:border-[var(--brand-spine)] focus-within:ring-2 focus-within:ring-[var(--brand-spine)]/25'
                      }`}
                    >
                      <Lock
                        className={`h-4 w-4 shrink-0 ${
                          hasError ? 'text-[var(--status-risk)]' : 'text-[var(--text-mute)]'
                        }`}
                      />
                      <input
                        id="erp-password"
                        type={showPass ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Enter ERP password"
                        autoComplete="current-password"
                        className="w-full bg-transparent text-[16px] lg:text-sm text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label={showPass ? 'Hide password' : 'Show password'}
                        className="text-[var(--text-mute)] hover:text-[var(--text-ink)] p-1"
                      >
                        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="animate-error-in rounded-[18px] border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2"
                      style={{
                        color: 'var(--status-risk)',
                        backgroundColor: 'var(--status-risk-bg)',
                        borderColor: 'var(--status-risk)',
                      }}
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-spine)] rounded shrink-0"
                  />
                  <span>Keep me signed in</span>
                </label>

                <div className="space-y-2.5">
                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-full bg-[var(--brand-spine)] px-4 py-2.5 text-sm font-semibold text-[#101218] inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                  >
                    <span>Sign in</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={enterDemoMode}
                      className="spine-control w-full min-h-[42px] !rounded-full px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-ink)] inline-flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--brand-spine)] shrink-0" />
                      <span>Try Live Demo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTourOpen(true)}
                      className="spine-control w-full min-h-[42px] !rounded-full px-3 py-2 text-xs font-bold text-[var(--brand-spine)] inline-flex items-center justify-center gap-1.5"
                    >
                      <PlayCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Start Tour</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="pt-4 border-t border-[var(--border-rule)] flex items-start justify-between gap-3 text-[10px] text-[var(--text-mute)]">
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldCheck
                  className="h-5 w-5 shrink-0 mt-0.5"
                  style={{ color: 'var(--status-safe)' }}
                />
                <span className="leading-tight">
                  Private &amp; encrypted on your device. <br /> No database · Connects straight to CGC.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="shrink-0 font-semibold text-[var(--brand-spine)] hover:underline pt-0.5"
              >
                Privacy
              </button>
            </div>
          </div>
        </main>
      </div>

      {tourOpen && <TourModal open={tourOpen} onClose={() => setTourOpen(false)} />}
      {privacyOpen && (
        <LegalPrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      )}
    </div>
  );
}
