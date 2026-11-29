import { get, set, del } from 'idb-keyval';
import type { LectureLogEntry, PortalSnapshot, UserSettings } from '@/types/portal';

const SNAPSHOT_KEY = 'cgc_pulse_snapshot_v2';
const DATELOGS_KEY = 'cgc_pulse_datelogs_v2';
const SETTINGS_KEY = 'cgc_pulse_settings_v1';
const LAST_STUDENT_KEY = 'cgc_mate_student_hint_v1';
const LEGACY_CREDS_KEY = 'cgc_pulse_creds_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  attendanceGoal: 75,
  subjectSort: 'default',
  theme: 'auto',
  showFeeAlert: true,
  autoRefreshOnOpen: false,
  semesterStart: '2026-07-27',
};

/** Purges any legacy plaintext credential entry stored in localStorage. */
export function purgeLegacyCredentials(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_CREDS_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export async function loadCachedSnapshot(): Promise<PortalSnapshot | null> {
  purgeLegacyCredentials();
  try {
    const snap = await get<PortalSnapshot>(SNAPSHOT_KEY);
    return snap || null;
  } catch {
    return null;
  }
}

export async function saveCachedSnapshot(snapshot: PortalSnapshot): Promise<void> {
  try {
    await set(SNAPSHOT_KEY, snapshot);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function loadCachedDateLogs(): Promise<Record<string, LectureLogEntry[]>> {
  try {
    return (await get<Record<string, LectureLogEntry[]>>(DATELOGS_KEY)) || {};
  } catch {
    return {};
  }
}

export async function saveCachedDateLogs(logs: Record<string, LectureLogEntry[]>): Promise<void> {
  try {
    await set(DATELOGS_KEY, logs);
  } catch {
    // Ignore
  }
}

export function loadSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

/** Stores only the non-secret Student ID hint when "Remember" is enabled (never passwords). */
export function loadRememberedStudentId(): string {
  if (typeof window === 'undefined') return '';
  purgeLegacyCredentials();
  try {
    return localStorage.getItem(LAST_STUDENT_KEY) || '';
  } catch {
    return '';
  }
}

export function saveRememberedStudentId(studentId: string | null): void {
  if (typeof window === 'undefined') return;
  purgeLegacyCredentials();
  try {
    if (studentId) {
      localStorage.setItem(LAST_STUDENT_KEY, studentId);
    } else {
      localStorage.removeItem(LAST_STUDENT_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    await del(SNAPSHOT_KEY);
    await del(DATELOGS_KEY);
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined') {
    purgeLegacyCredentials();
    try {
      localStorage.removeItem(LAST_STUDENT_KEY);
    } catch {
      // Ignore
    }
  }
}
