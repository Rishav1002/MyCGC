'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { MyCgcLogo } from '@/components/Logo';
import { applyDocumentTheme } from '@/lib/theme';
import {
  loadCachedSnapshot,
  loadRememberedStudentId,
  loadSealedSessionToken,
  loadSettings,
  saveCachedDateLogs,
  saveCachedSnapshot,
  saveRememberedStudentId,
  saveSealedSessionToken,
  saveSettings,
} from '@/lib/storage';
import type { PortalSnapshot, ThemeMode } from '@/types/portal';

const THEME_CYCLE: ThemeMode[] = ['auto', 'dark', 'light'];

/**
 * Focused Spines Login Page (/login):
 * Authenticates with CGC ERP and immediately enters the workspace;
 * full semester attendance history syncs automatically inside the dashboard.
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

  useEffect(() => {
    document.title = 'My CGC - Sign In';
    const rememberedId = loadRememberedStudentId();
    if (rememberedId) {
      setUsername(rememberedId);
    }

    const s = loadSettings();
    setTheme(s.theme);

    void Promise.all([loadCachedSnapshot(), loadSealedSessionToken()]).then(
      ([snap, token]) => {
        if (snap?.mode === 'live' && s.autoRefreshOnOpen && token) {
          router.replace('/');
        }
      },
    );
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

  const cycleTheme = () => {
    const idx = THEME_CYCLE.indexOf(theme);
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length] ?? 'auto';
    setTheme(next);
    const cur = loadSettings();
    saveSettings({ ...cur, theme: next });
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
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.snapshot) {
        throw new Error(data.error || 'Could not sign in to CGC ERP.');
      }

      saveRememberedStudentId(remember ? id : null);
      await saveSealedSessionToken(data.sessionToken ?? null, remember);
      await saveCachedDateLogs(data.snapshot.dateLogs);
      await saveCachedSnapshot(data.snapshot);
      try {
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
    <div className="min-h-dvh relative flex flex-col justify-between px-4 sm:px-6 login-safe-frame bg-[var(--bg-ground)]">
      {/* Uniform Minimal Dotted-Square Pattern */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="tab-pattern-overlay" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-md flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2.5">
          <MyCgcLogo size={32} />
          <span className="font-display text-base tracking-tight text-[var(--text-ink)]">
            <span className="font-extrabold">My</span>{' '}
            <span className="font-semibold opacity-75">CGC</span>
          </span>
        </div>

        <button
          type="button"
          onClick={cycleTheme}
          aria-label={`Theme: ${theme === 'auto' ? 'System' : theme}`}
          className="spine-control min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
        >
          {theme === 'auto' ? (
            <Monitor className="h-3.5 w-3.5" />
          ) : theme === 'dark' ? (
            <Moon className="h-3.5 w-3.5" />
          ) : (
            <Sun className="h-3.5 w-3.5" />
          )}
          <span className="capitalize">{theme === 'auto' ? 'System' : theme}</span>
        </button>
      </div>

      <main className="relative z-10 mx-auto w-full max-w-md my-auto py-8">
        <div className="spine-card p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3.5">
            <MyCgcLogo size={52} />
            <div>
              <h1 className="font-display text-xl font-bold text-[var(--text-ink)]">
                <span className="font-extrabold">My</span>{' '}
                <span className="font-semibold opacity-75">CGC</span>
              </h1>
              <p className="text-xs text-[var(--text-mute)]">
                Structured Student Dashboard with an improved UI.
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
                <div className="spine-inset border border-[var(--border-rule)] flex items-center gap-2.5 px-3.5 py-2.5 focus-within:border-[var(--brand-spine)]">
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
                <div className="spine-inset border border-[var(--border-rule)] flex items-center gap-2.5 px-3.5 py-2.5 focus-within:border-[var(--brand-spine)]">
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
                <span>Remember credentials on this device only</span>
              </label>

              {error && (
                <div
                  className="rounded-[8px] border px-3.5 py-2.5 text-xs font-medium"
                  style={{
                    color: 'var(--status-risk)',
                    backgroundColor: 'var(--status-risk-bg)',
                    borderColor: 'var(--status-risk)',
                  }}
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-[8px] bg-[var(--brand-spine)] px-4 py-2.5 text-sm font-semibold text-[var(--brand-ink)] inline-flex items-center justify-center gap-2 hover:opacity-90"
              >
                <span>Sign in</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-[var(--border-rule)] flex items-start gap-2.5 text-xs text-[var(--text-mute)]">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--status-safe)' }} />
            <span>
              Direct HTTPS login to student.cgc.ac.in via an encrypted HttpOnly session cookie. Passwords are never saved to browser storage.
            </span>
          </div>
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-md text-center text-xs text-[var(--text-mute)]">
        <span className="font-display">
          <strong className="font-extrabold text-[var(--text-secondary)]">My</strong>{' '}
          <span className="font-semibold opacity-75">CGC</span>
        </span>{' '}
        · Structured Student Dashboard with an improved UI.
      </footer>
    </div>
  );
}
