'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { clearAllLocalData } from '@/lib/storage';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ reset }: GlobalErrorProps) {
  const router = useRouter();
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    // Keep client console free of PII; surface minimal message for debugging only
  }, []);

  const handleClearAndSignIn = async () => {
    if (clearing) return;
    setClearing(true);
    await clearAllLocalData();
    router.replace('/login');
  };

  return (
    <main className="min-h-dvh flex items-center justify-center p-5 bg-[var(--bg-ground)] text-[var(--text-ink)]">
      <div className="spine-card w-full max-w-[420px] p-6 space-y-5 text-center">
        <div
          className="mx-auto h-12 w-12 rounded-2xl flex items-center justify-center border border-[var(--border-rule)]"
          style={{
            backgroundColor: 'var(--status-risk-bg)',
            color: 'var(--status-risk)',
          }}
        >
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-lg font-extrabold tracking-tight text-[var(--text-ink)]">
            Something went wrong
          </h1>
          <p className="text-xs leading-relaxed text-[var(--text-mute)]">
            My CGC hit an unexpected error. Try reloading, or clear local cached data and sign in again.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="h-10 w-full rounded-full bg-[var(--brand-spine)] text-[#101218] text-xs font-bold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reload
          </button>

          <button
            type="button"
            onClick={() => void handleClearAndSignIn()}
            disabled={clearing}
            className="h-10 w-full rounded-full border border-[var(--border-rule)] bg-[var(--bg-inset)] text-[var(--text-ink)] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--bg-inset-hover)] transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5 text-[var(--text-mute)]" aria-hidden="true" />
            {clearing ? 'Clearing…' : 'Clear local cache & sign in'}
          </button>
        </div>
      </div>
    </main>
  );
}
