import { get, set, del } from 'idb-keyval';
import { isSameAsStudentName, sanitizeFacultyName } from '@/lib/attendance-math';
import type { LectureLogEntry, PortalSnapshot, UserSettings } from '@/types/portal';

const SNAPSHOT_KEY = 'cgc_pulse_snapshot_v2';
const DATELOGS_KEY = 'cgc_pulse_datelogs_v2';
const SETTINGS_KEY = 'cgc_pulse_settings_v1';
const LAST_STUDENT_KEY = 'cgc_mate_student_hint_v1';
const SEALED_SESSION_KEY = 'cgc_mate_sealed_session_v1';
const LAST_FULL_SYNC_KEY = 'cgc_mate_last_full_sync_v1';
const LEGACY_FACULTY_MAP_KEY = 'cgc_mate_faculty_map_v1';
const FACULTY_MAP_KEY = 'cgc_mate_faculty_map_v2';
const LEGACY_CREDS_KEY = 'cgc_pulse_creds_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  attendanceGoal: 75,
  subjectSort: 'default',
  theme: 'auto',
  showFeeAlert: true,
  autoRefreshOnOpen: false,
  semesterStart: '2026-07-27',
};

/** Purges any legacy plaintext credential entry and polluted v1 faculty cache in localStorage. */
export function purgeLegacyCredentials(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_CREDS_KEY);
    localStorage.removeItem(LEGACY_FACULTY_MAP_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function mergeFacultyMaps(
  existing?: Record<string, string> | null,
  incoming?: Record<string, string> | null,
  studentName?: string | null,
): Record<string, string> {
  const merged: Record<string, string> = {};
  const absorb = (source?: Record<string, string> | null) => {
    if (!source) return;
    for (const [k, v] of Object.entries(source)) {
      const key = k.trim();
      const val = sanitizeFacultyName(v);
      if (!key || !val || isSameAsStudentName(val, studentName)) continue;
      const prev = merged[key];
      if (!prev || val.length > prev.length) {
        merged[key] = val;
      }
    }
  };
  absorb(existing);
  absorb(incoming);
  return merged;
}

export function loadCachedFacultyMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(FACULTY_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveCachedFacultyMap(map: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FACULTY_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function cleanSnapshotFaculty(snapshot: PortalSnapshot): PortalSnapshot {
  const studentName = snapshot.identity?.name;
  const cleanFac = (raw?: string | null): string => {
    const s = sanitizeFacultyName(raw);
    return s && !isSameAsStudentName(s, studentName) ? s : '';
  };

  const persistedFaculty = loadCachedFacultyMap();
  const cleanedFaculty = mergeFacultyMaps(persistedFaculty, snapshot.facultyBySubject, studentName);

  return {
    ...snapshot,
    weeklyRoutine: snapshot.weeklyRoutine.map((s) => ({
      ...s,
      faculty: cleanFac(s.faculty),
    })),
    dailyRoutine: snapshot.dailyRoutine.map((s) => ({
      ...s,
      faculty: cleanFac(s.faculty),
    })),
    academic: {
      ...snapshot.academic,
      subjects: snapshot.academic.subjects.map((sub) => {
        const cleaned = cleanFac(sub.faculty);
        return cleaned ? { ...sub, faculty: cleaned } : { ...sub, faculty: undefined };
      }),
    },
    ...(Object.keys(cleanedFaculty).length > 0
      ? { facultyBySubject: cleanedFaculty }
      : { facultyBySubject: undefined }),
  };
}

export async function loadCachedSnapshot(): Promise<PortalSnapshot | null> {
  purgeLegacyCredentials();
  try {
    const snap = await get<PortalSnapshot>(SNAPSHOT_KEY);
    if (!snap) return null;
    return cleanSnapshotFaculty(snap);
  } catch {
    return null;
  }
}

export async function saveCachedSnapshot(snapshot: PortalSnapshot): Promise<void> {
  try {
    const cleaned = cleanSnapshotFaculty(snapshot);
    if (cleaned.facultyBySubject && Object.keys(cleaned.facultyBySubject).length > 0) {
      saveCachedFacultyMap(cleaned.facultyBySubject);
    }
    await set(SNAPSHOT_KEY, cleaned);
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

/**
 * Stores only the server-sealed AES-256-GCM opaque session token (never plaintext passwords)
 * so iOS standalone Home Screen PWAs survive app restarts even if iOS evicts fetch cookies.
 */
export async function loadSealedSessionToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  purgeLegacyCredentials();
  try {
    const fromLs = localStorage.getItem(SEALED_SESSION_KEY);
    if (fromLs) return fromLs;
    const fromSs = sessionStorage.getItem(SEALED_SESSION_KEY);
    if (fromSs) return fromSs;
    const fromIdb = await get<string>(SEALED_SESSION_KEY);
    return fromIdb || null;
  } catch {
    return null;
  }
}

export async function saveSealedSessionToken(
  token: string | null,
  remember = true,
): Promise<void> {
  if (typeof window === 'undefined') return;
  purgeLegacyCredentials();
  try {
    if (!token) {
      localStorage.removeItem(SEALED_SESSION_KEY);
      sessionStorage.removeItem(SEALED_SESSION_KEY);
      await del(SEALED_SESSION_KEY);
      return;
    }
    if (remember) {
      localStorage.setItem(SEALED_SESSION_KEY, token);
      sessionStorage.removeItem(SEALED_SESSION_KEY);
      await set(SEALED_SESSION_KEY, token);
    } else {
      sessionStorage.setItem(SEALED_SESSION_KEY, token);
      localStorage.removeItem(SEALED_SESSION_KEY);
      await del(SEALED_SESSION_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastFullSyncAt(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_FULL_SYNC_KEY);
    if (!raw) return null;
    const ts = Date.parse(raw);
    return Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
}

export function saveLastFullSyncAt(iso: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (iso) {
      localStorage.setItem(LAST_FULL_SYNC_KEY, iso);
    } else {
      localStorage.removeItem(LAST_FULL_SYNC_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    await del(SNAPSHOT_KEY);
    await del(DATELOGS_KEY);
    await del(SEALED_SESSION_KEY);
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined') {
    purgeLegacyCredentials();
    try {
      localStorage.removeItem(LAST_STUDENT_KEY);
      localStorage.removeItem(SEALED_SESSION_KEY);
      localStorage.removeItem(LAST_FULL_SYNC_KEY);
      localStorage.removeItem(FACULTY_MAP_KEY);
      sessionStorage.removeItem(SEALED_SESSION_KEY);
    } catch {
      // Ignore
    }
  }
}
