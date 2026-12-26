import { get, set, del } from 'idb-keyval';
import {
  getDefaultSemesterStart,
  isBetterFacultyName,
  isSameAsStudentName,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import type {
  LectureLogEntry,
  PortalSnapshot,
  SemesterArchiveRecord,
  UserSettings,
} from '@/types/portal';

const SNAPSHOT_KEY = 'my_cgc_snapshot_v1';
const DATELOGS_KEY = 'my_cgc_datelogs_v1';
const SEM_ARCHIVES_KEY = 'my_cgc_sem_archives_v1';
const SETTINGS_KEY = 'my_cgc_settings_v1';
const LAST_STUDENT_KEY = 'my_cgc_student_hint_v1';
const LAST_FULL_SYNC_KEY = 'my_cgc_last_full_sync_v1';
const LAST_SYNC_MODE_KEY = 'my_cgc_last_sync_mode_v1';
const FACULTY_MAP_KEY = 'my_cgc_faculty_map_v2';

const LEGACY_LOCAL_KEYS = [
  'cgc_pulse_creds_v1',
  'cgc_pulse_settings_v1',
  'cgc_mate_student_hint_v1',
  'cgc_mate_last_full_sync_v1',
  'cgc_mate_faculty_map_v1',
  'cgc_mate_faculty_map_v2',
  'cgc_mate_sealed_session_v1',
  'cgc_mate_sidebar_collapsed_v1',
  'my_cgc_faculty_map_v1',
  'my_cgc_sem_save_dismissed_v1',
];

const LEGACY_SESSION_KEYS = [
  'cgc_mate_sealed_session_v1',
  'cgc_mate_just_logged_in',
  'cgc_demo_mode',
];

const LEGACY_IDB_KEYS = [
  'cgc_pulse_snapshot_v2',
  'cgc_pulse_datelogs_v2',
  'cgc_mate_sealed_session_v1',
];

export const DEFAULT_SETTINGS: UserSettings = {
  attendanceGoal: 75,
  subjectSort: 'low-high',
  theme: 'auto',
  showFeeAlert: true,
  autoRefreshOnOpen: false,
  semesterStart: getDefaultSemesterStart(),
};

/** Purges legacy cgc_pulse_* / cgc_mate_* localStorage, sessionStorage, and IndexedDB entries. */
export function purgeLegacyStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_LOCAL_KEYS) {
      localStorage.removeItem(key);
    }
    for (const key of LEGACY_SESSION_KEYS) {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
  for (const idbKey of LEGACY_IDB_KEYS) {
    void del(idbKey).catch(() => null);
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
      const key = k.trim().toUpperCase();
      const val = sanitizeFacultyName(v);
      if (!key || !val || isSameAsStudentName(val, studentName)) continue;
      if (isBetterFacultyName(val, merged[key])) {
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
  purgeLegacyStorage();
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
    // Strip fields stored in dedicated IndexedDB keys (my_cgc_datelogs_v1 / my_cgc_sem_archives_v1)
    // to avoid double-serializing large history blobs on every sync.
    const slim: PortalSnapshot = {
      ...cleaned,
      dateLogs: {},
      semesterArchives: undefined,
    };
    await set(SNAPSHOT_KEY, slim);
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

function persistentSemArchivesKey(studentId: string): string {
  return `${SEM_ARCHIVES_KEY}:${studentId.trim().toUpperCase()}`;
}

export async function loadSemesterArchives(): Promise<Record<string, SemesterArchiveRecord>> {
  try {
    return (await get<Record<string, SemesterArchiveRecord>>(SEM_ARCHIVES_KEY)) || {};
  } catch {
    return {};
  }
}

export async function saveSemesterArchives(
  archives: Record<string, SemesterArchiveRecord>,
): Promise<void> {
  try {
    await set(SEM_ARCHIVES_KEY, archives);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/** Loads semester archives persisted per studentId so they survive logout & re-login. */
export async function loadPersistentSemesterArchives(
  studentId: string,
): Promise<Record<string, SemesterArchiveRecord>> {
  const normalizedId = studentId.trim();
  if (!normalizedId) return {};
  try {
    return (
      (await get<Record<string, SemesterArchiveRecord>>(
        persistentSemArchivesKey(normalizedId),
      )) || {}
    );
  } catch {
    return {};
  }
}

/** Saves semester archives scoped by studentId (never cleared on logout). */
export async function savePersistentSemesterArchives(
  studentId: string,
  archives: Record<string, SemesterArchiveRecord>,
): Promise<void> {
  const normalizedId = studentId.trim();
  if (!normalizedId) return;
  try {
    await set(persistentSemArchivesKey(normalizedId), archives);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const merged: UserSettings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    if (merged.subjectSort === 'default') {
      merged.subjectSort = 'low-high';
    }
    return merged;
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

/** Stores only the non-secret Student ID hint when "Keep me signed in" is enabled (never passwords). */
export function loadRememberedStudentId(): string {
  if (typeof window === 'undefined') return '';
  purgeLegacyStorage();
  try {
    return localStorage.getItem(LAST_STUDENT_KEY) || '';
  } catch {
    return '';
  }
}

export function saveRememberedStudentId(studentId: string | null): void {
  if (typeof window === 'undefined') return;
  purgeLegacyStorage();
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

export function loadLastSyncMode(): 'quick' | 'full' | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_SYNC_MODE_KEY);
    return raw === 'quick' || raw === 'full' ? raw : null;
  } catch {
    return null;
  }
}

export function saveLastSyncMode(mode: 'quick' | 'full' | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (mode) {
      localStorage.setItem(LAST_SYNC_MODE_KEY, mode);
    } else {
      localStorage.removeItem(LAST_SYNC_MODE_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function clearAllLocalData(): Promise<void> {
  try {
    await del(SNAPSHOT_KEY);
    await del(DATELOGS_KEY);
    await del(SEM_ARCHIVES_KEY);
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined') {
    purgeLegacyStorage();
    try {
      localStorage.removeItem(LAST_STUDENT_KEY);
      localStorage.removeItem(LAST_FULL_SYNC_KEY);
      localStorage.removeItem(LAST_SYNC_MODE_KEY);
      localStorage.removeItem(FACULTY_MAP_KEY);
    } catch {
      // Ignore
    }
  }
}
