'use client';

import { useEffect } from 'react';
import type { NavPage } from '@/types/portal';

const VALID_PAGES = new Set<NavPage>([
  'today',
  'attendance',
  'routine',
  'more',
  'marks',
  'datesheet',
  'fees',
  'academic',
  'events',
  'profile',
  'settings',
]);

export function parseNavTabFromUrl(search: string): NavPage {
  const raw = new URLSearchParams(search).get('tab')?.trim().toLowerCase();
  if (!raw) return 'today';
  if (raw === 'exams') return 'datesheet';
  if (raw === 'hub') return 'more';
  return VALID_PAGES.has(raw as NavPage) ? (raw as NavPage) : 'today';
}

export function pushNavTabToUrl(page: NavPage): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (page === 'today') {
    url.searchParams.delete('tab');
  } else {
    url.searchParams.set('tab', page);
  }
  const nextHref = `${url.pathname}${url.search}${url.hash}`;
  if (nextHref !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.pushState({ tab: page }, '', nextHref);
  }
}

export function useUrlTabSync(onPopStateTab: (page: NavPage) => void) {
  useEffect(() => {
    const initial = parseNavTabFromUrl(window.location.search);
    if (initial !== 'today') {
      onPopStateTab(initial);
    }

    const onPopState = () => {
      onPopStateTab(parseNavTabFromUrl(window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [onPopStateTab]);
}
