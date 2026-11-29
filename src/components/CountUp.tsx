'use client';

import { useEffect, useRef, useState } from 'react';
import { formatPct } from '@/lib/format';

interface CountUpProps {
  value: number;
  decimals?: number;
  duration?: number;
  replayKey?: number | string;
  trimDecimals?: boolean;
  suffix?: string;
  prefix?: string;
  className?: string;
}

/**
 * Smoothly rolls numeric displays using rAF.
 * StrictMode-safe: commits `prevReplayRef` only after animation completes
 * so StrictMode double-mount never aborts replay from 0.
 */
export function CountUp({
  value,
  decimals = 0,
  duration = 540,
  replayKey,
  trimDecimals = true,
  suffix = '',
  prefix = '',
  className = '',
}: CountUpProps) {
  const target = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState<number>(() => (replayKey ? 0 : target));
  const prevRef = useRef<number>(target);
  const prevReplayRef = useRef<number | string | undefined>(undefined);

  useEffect(() => {
    const hasReplayTrigger = Boolean(replayKey);
    const isReplay = hasReplayTrigger && prevReplayRef.current !== replayKey;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      prevRef.current = target;
      prevReplayRef.current = replayKey;
      setDisplay(target);
      return;
    }

    const startVal = isReplay ? 0 : prevRef.current;
    if (!isReplay && Math.abs(target - startVal) < 0.001) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }

    if (isReplay) {
      setDisplay(0);
    }

    let rafId = 0;
    const startTime = performance.now();
    let lastPaintTime = startTime;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);

      // Cap React state updates to ~30fps on 120Hz displays while always committing final frame
      if (t >= 1 || now - lastPaintTime >= 32) {
        lastPaintTime = now;
        const eased = 1 - Math.pow(1 - t, 3);
        const current = startVal + (target - startVal) * eased;
        setDisplay(t >= 1 ? target : current);
      }

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
        prevReplayRef.current = replayKey;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration, replayKey]);

  const formatted =
    decimals > 0
      ? trimDecimals
        ? formatPct(display, decimals)
        : display.toFixed(decimals)
      : Math.round(display).toString();

  return (
    <span className={`tnum ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
