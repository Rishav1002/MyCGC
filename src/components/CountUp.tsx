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
  format?: (n: number) => string;
  className?: string;
}

/**
 * Smoothly rolls numeric displays using rAF.
 * Hydration-safe (reads prefers-reduced-motion inside useEffect) and StrictMode-safe.
 */
export function CountUp({
  value,
  decimals = 0,
  duration = 540,
  replayKey,
  trimDecimals = true,
  suffix = '',
  prefix = '',
  format,
  className = '',
}: CountUpProps) {
  const target = Number.isFinite(value) ? value : 0;
  const [reducedMotion, setReducedMotion] = useState(false);
  const [display, setDisplay] = useState<number>(target);
  const prevRef = useRef<number>(target);
  const prevReplayRef = useRef<number | string | undefined>(undefined);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const hasReplayTrigger = Boolean(replayKey);
    const isReplay = hasReplayTrigger && prevReplayRef.current !== replayKey;

    if (reducedMotion) {
      prevRef.current = target;
      prevReplayRef.current = replayKey;
      const raf = requestAnimationFrame(() => setDisplay(target));
      return () => cancelAnimationFrame(raf);
    }

    const startVal = isReplay ? 0 : prevRef.current;
    if (!isReplay && Math.abs(target - startVal) < 0.001) {
      prevRef.current = target;
      const raf = requestAnimationFrame(() => setDisplay(target));
      return () => cancelAnimationFrame(raf);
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

    rafId = requestAnimationFrame(() => {
      if (isReplay) setDisplay(0);
      tick(performance.now());
    });
    return () => cancelAnimationFrame(rafId);
  }, [target, duration, replayKey, reducedMotion]);

  const shownValue = reducedMotion ? target : display;
  const formatted = format
    ? format(shownValue)
    : decimals > 0
      ? trimDecimals
        ? formatPct(shownValue, decimals)
        : shownValue.toFixed(decimals)
      : Math.round(shownValue).toString();

  return (
    <span className={`tnum ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
