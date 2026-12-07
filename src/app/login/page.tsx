'use client';

import { useEffect, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { MyCgcLogo } from '@/components/Logo';
import { applyDocumentTheme } from '@/lib/theme';

const TourModal = dynamic(
  () => import('@/components/TourModal').then((m) => m.TourModal),
  { ssr: false },
);
const LegalPrivacySheet = dynamic(
  () =>
    import('@/components/LegalPrivacySheet').then((m) => m.LegalPrivacySheet),
  { ssr: false },
);
import {
  loadCachedSnapshot,
  loadRememberedStudentId,
  loadSettings,
  saveCachedDateLogs,
  saveCachedSnapshot,
  saveLastFullSyncAt,
  saveRememberedStudentId,
} from '@/lib/storage';
import type { PortalSnapshot, ThemeMode } from '@/types/portal';

/**
 * Clean Login Page (/login):
 * - Includes CGC Portal Extension pill & description
 * - Launches shared-demo Start Tour modal & Lightweight Legal/Privacy Sheet
 */
export default function ErpLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncStage, setSyncStage] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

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
      sessionStorage.setItem('cgc_demo_mode', '1');
    } catch {
      // Ignore sessionStorage restriction
    }
    router.push('/?demo=1');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const id = username.trim();
    if (!id || !password) return;

    setLoading(true);
    setError(null);
    setSyncStage('Signing in…');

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
        throw new Error(data.error || 'Could not sign in to CGC ERP.');
      }

      saveRememberedStudentId(remember ? id : null);
      await saveCachedDateLogs(data.snapshot.dateLogs);
      await saveCachedSnapshot(data.snapshot);
      saveLastFullSyncAt(data.snapshot.syncedAt);
      try {
        sessionStorage.removeItem('cgc_demo_mode');
        sessionStorage.setItem('cgc_mate_just_logged_in', '1');
      } catch {
        // Ignore sessionStorage restriction
      }

      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach CGC ERP.');
      setSyncStage(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh relative flex flex-col justify-center px-4 sm:px-6 login-safe-frame bg-[var(--bg-ground)]">
      {/* Uniform Minimal Dotted-Square Pattern */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="tab-pattern-overlay" />
      </div>

      <main className="relative z-10 mx-auto w-full max-w-md py-6">
        <div className="spine-card p-6 sm:p-8 space-y-5">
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

          {loading ? (
            <div className="space-y-4 py-2" aria-busy="true">
              <div className="spine-inset p-4 border border-[var(--border-rule)] space-y-3">
                <div className="text-xs font-semibold text-[var(--text-ink)]">
                  {syncStage || 'Signing in…'}
                </div>
                <div className="skeleton-block h-3 w-4/5" />
                <div className="skeleton-block h-3 w-3/5" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="skeleton-block h-16" />
                <div className="skeleton-block h-16" />
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="erp-username"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Student ID
                </label>
                <div className="spine-inset border border-[var(--border-rule)] flex items-center gap-2.5 px-3.5 py-2.5 transition-colors focus-within:border-[var(--brand-spine)] focus-within:ring-2 focus-within:ring-[var(--brand-spine)]/25">
                  <User className="h-4 w-4 text-[var(--text-mute)] shrink-0" />
                  <input
                    id="erp-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your CGC ID"
                    autoComplete="username"
                    required
                    className="w-full bg-transparent text-sm text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="erp-password"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Password
                </label>
                <div className="spine-inset border border-[var(--border-rule)] flex items-center gap-2.5 px-3.5 py-2.5 transition-colors focus-within:border-[var(--brand-spine)] focus-within:ring-2 focus-within:ring-[var(--brand-spine)]/25">
                  <Lock className="h-4 w-4 text-[var(--text-mute)] shrink-0" />
                  <input
                    id="erp-password"
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter ERP password"
                    autoComplete="current-password"
                    required
                    className="w-full bg-transparent text-sm text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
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

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-spine)] rounded shrink-0"
                />
                <span>Keep me signed in for 30 days</span>
              </label>

              {error && (
                <div
                  className="rounded-[18px] border px-3.5 py-2.5 text-xs font-medium"
                  style={{
                    color: 'var(--status-risk)',
                    backgroundColor: 'var(--status-risk-bg)',
                    borderColor: 'var(--status-risk)',
                  }}
                >
                  {error}
                </div>
              )}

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

      {tourOpen && <TourModal open={tourOpen} onClose={() => setTourOpen(false)} />}
      {privacyOpen && (
        <LegalPrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      )}
    </div>
  );
}
