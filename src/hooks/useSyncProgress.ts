'use client';

import { useEffect, useState } from 'react';

export interface BatchProgress {
  done: number;
  total: number;
}

interface UseSyncProgressOptions {
  basePct?: number;
  indeterminateStart?: number;
  indeterminateCap?: number;
}

export function computeSyncProgress(
  isSyncing: boolean,
  batchProgress: BatchProgress | null | undefined,
  indeterminatePct: number,
  basePct = 36,
): { hasBatch: boolean; syncProgress: number } {
  if (!isSyncing) return { hasBatch: false, syncProgress: 0 };
  const hasBatch = Boolean(batchProgress && batchProgress.total > 0);
  if (hasBatch) {
    const ratio = batchProgress!.done / batchProgress!.total;
    return {
      hasBatch: true,
      syncProgress: Math.min(100, Math.round(basePct + ratio * (100 - basePct))),
    };
  }
  return { hasBatch: false, syncProgress: indeterminatePct };
}

/**
 * Monotonic sync progress helper:
 * - During login/handshake (before batchProgress): gently advances 14% -> 36%
 * - During batch sync: continues smoothly from 36% -> 100% without resetting to 0
 */
export function useSyncProgress(
  isSyncing: boolean,
  batchProgress: BatchProgress | null | undefined,
  options: UseSyncProgressOptions = {},
): { hasBatch: boolean; syncProgress: number } {
  const {
    basePct = 36,
    indeterminateStart = 14,
    indeterminateCap = 36,
  } = options;
  const hasBatch = Boolean(batchProgress && batchProgress.total > 0);
  const [indeterminatePct, setIndeterminatePct] = useState(indeterminateStart);

  useEffect(() => {
    if (!isSyncing || hasBatch) return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const resetId = window.requestAnimationFrame(() =>
      setIndeterminatePct(indeterminateStart),
    );
    const intervalId = window.setInterval(() => {
      setIndeterminatePct((prev) =>
        prev >= indeterminateCap
          ? indeterminateCap
          : Math.min(indeterminateCap, prev + 3),
      );
    }, 220);

    return () => {
      window.cancelAnimationFrame(resetId);
      window.clearInterval(intervalId);
    };
  }, [isSyncing, hasBatch, indeterminateStart, indeterminateCap]);

  return computeSyncProgress(isSyncing, batchProgress, indeterminatePct, basePct);
}
