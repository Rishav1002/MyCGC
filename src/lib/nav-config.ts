import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  GraduationCap,
  Home,
  Megaphone,
  RefreshCw,
  SlidersHorizontal,
  Trophy,
  UserRound,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { NavPage } from '@/types/portal';

export interface NavPageMeta {
  id: Exclude<NavPage, 'more'>;
  label: string;
  dockLabel?: string;
  icon: LucideIcon;
}

export const NAV_PAGE_META: Record<Exclude<NavPage, 'more'>, NavPageMeta> = {
  today: {
    id: 'today',
    label: 'Today',
    icon: Home,
  },
  attendance: {
    id: 'attendance',
    label: 'Attendance',
    dockLabel: 'Attend',
    icon: ClipboardCheck,
  },
  routine: {
    id: 'routine',
    label: 'Log',
    icon: CalendarDays,
  },
  marks: {
    id: 'marks',
    label: 'Results',
    icon: Trophy,
  },
  datesheet: {
    id: 'datesheet',
    label: 'Up-Coming Exams',
    icon: GraduationCap,
  },
  academic: {
    id: 'academic',
    label: 'Academic',
    icon: BookOpen,
  },
  fees: {
    id: 'fees',
    label: 'Fees',
    icon: Wallet,
  },
  events: {
    id: 'events',
    label: 'Events & Notices',
    icon: Megaphone,
  },
  profile: {
    id: 'profile',
    label: 'Profile',
    icon: UserRound,
  },
  settings: {
    id: 'settings',
    label: 'Settings',
    icon: SlidersHorizontal,
  },
};

export interface SyncModeMeta {
  mode: 'quick' | 'full';
  label: string;
  description: string;
  icon: LucideIcon;
}

export const SYNC_MODES: Record<'quick' | 'full', SyncModeMeta> = {
  quick: {
    mode: 'quick',
    label: 'Quick Sync',
    description: 'Best for Attendance Check',
    icon: Zap,
  },
  full: {
    mode: 'full',
    label: 'Full Sync',
    description: 'Refreshes all data from scratch',
    icon: RefreshCw,
  },
};
