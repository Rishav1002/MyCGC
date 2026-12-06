'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type RevealCallback = () => void;

let sharedObserver: IntersectionObserver | null = null;
const callbackMap = new WeakMap<Element, RevealCallback>();

function getObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const cb = callbackMap.get(entry.target);
            cb?.();
            callbackMap.delete(entry.target);
            sharedObserver?.unobserve(entry.target);
          }
        }
      },
      {
        rootMargin: '24px 0px -8px 0px',
        threshold: 0.04,
      },
    );
  }
  return sharedObserver;
}

interface ScrollRevealCardProps {
  children: ReactNode;
  className?: string;
}

/**
 * Lightweight GPU-only scroll reveal: cards entering from below glide cleanly
 * from left-middle at 210ms using one shared IntersectionObserver.
 * Cards already visible on screen or scrolled past remain immediately visible.
 */
export function ScrollRevealCard({ children, className = '' }: ScrollRevealCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }

    const observer = getObserver();
    if (!observer) {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }

    callbackMap.set(el, () => setVisible(true));
    observer.observe(el);

    return () => {
      callbackMap.delete(el);
      observer.unobserve(el);
    };
  }, []);

  return (
    <div
      ref={ref}
      data-visible={visible}
      className={`reveal-card ${className}`}
    >
      {children}
    </div>
  );
}
