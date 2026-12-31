'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Coffee,
  LayoutGrid,
  List,
  MapPin,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  buildFacultyDirectory,
  getNextRoutineSlot,
  normalizeLectureKind,
  parseTimeRange,
  resolveFacultyName,
  sanitizeFacultyName,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import { formatDateDdMmYyyy, toTitleCase } from '@/lib/format';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import type { PortalSnapshot, RoutineSlot, SubjectAttendance } from '@/types/portal';

function formatMins24h(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatDateHeading(iso: string): { dayName: string; shortDate: string; fullHeading: string } {
  const d = new Date(`${iso}T12:00:00`);
  const dayName = Number.isNaN(d.getTime())
    ? 'Today'
    : d.toLocaleDateString('en-US', { weekday: 'long' });
  const parts = iso.split('-');
  if (parts.length !== 3) return { dayName, shortDate: iso, fullHeading: dayName };
  const [y, m, day] = parts;
  const shortDate = `${day}/${m}/${y.slice(-2)}`;
  return { dayName, shortDate, fullHeading: `${dayName} · ${shortDate}` };
}

function getIsoForWeekdayInCurrentWeek(targetDayIdx: number, todayIso: string): string {
  const base = new Date(`${todayIso}T12:00:00`);
  const currentMonOffset = (base.getDay() + 6) % 7; // Mon=0..Sun=6
  const targetMonOffset = (targetDayIdx + 6) % 7;
  const diff = targetMonOffset - currentMonOffset;
  const next = new Date(base);
  next.setDate(base.getDate() + diff);
  return toLocalIsoDate(next);
}

const DAYS = [
  { idx: 1, short: 'Mon', full: 'Monday' },
  { idx: 2, short: 'Tue', full: 'Tuesday' },
  { idx: 3, short: 'Wed', full: 'Wednesday' },
  { idx: 4, short: 'Thu', full: 'Thursday' },
  { idx: 5, short: 'Fri', full: 'Friday' },
  { idx: 6, short: 'Sat', full: 'Saturday' },
  { idx: 0, short: 'Sun', full: 'Sunday' },
];

interface RoutineViewProps {
  snapshot: PortalSnapshot;
  subjects?: SubjectAttendance[];
  overallPresent?: number;
  overallTotal?: number;
  attendanceGoal?: number;
  isDark?: boolean;
  onFetchSingleDate?: (dateIso: string) => Promise<void>;
}

/**
 * Unified Schedule & Lecture Log View (Option 2 + Bunk A):
 * - Full date heading (e.g. Thursday · 03/12/26) + single-row Mon–Sun pills
 * - Pop-out centered calendar modal to inspect any date's attendance log on the timeline
 * - Impact-only Safe to Bunk (Bunk A) drawer showing exact % drop per subject & overall
 */
export function RoutineView({
  snapshot,
  subjects = [],
  overallPresent = 0,
  overallTotal = 0,
  attendanceGoal = 75,
  onFetchSingleDate,
}: RoutineViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(), []);
  const todayDayIdx = useMemo(() => new Date(`${todayIso}T12:00:00`).getDay(), [todayIso]);

  const [selectedDate, setSelectedDate] = useState<string>(() => todayIso);
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');
  const [showBunkPlanner, setShowBunkPlanner] = useState<boolean>(false);
  const [calOpen, setCalOpen] = useState<boolean>(false);
  const [fetchingSingle, setFetchingSingle] = useState<boolean>(false);

  const [calYear, setCalYear] = useState<number>(() => Number(todayIso.slice(0, 4)) || 2026);
  const [calMonth, setCalMonth] = useState<number>(() => (Number(todayIso.slice(5, 7)) || 1) - 1);
  const calDialogRef = useRef<HTMLDivElement | null>(null);
  const closeCal = useCallback(() => setCalOpen(false), []);
  useFocusTrap(calOpen, calDialogRef, closeCal);

  const selectedDay = useMemo(() => {
    const d = new Date(`${selectedDate}T12:00:00`);
    return Number.isNaN(d.getTime()) ? todayDayIdx : d.getDay();
  }, [selectedDate, todayDayIdx]);

  const dateMeta = useMemo(() => formatDateHeading(selectedDate), [selectedDate]);
  const facultyDir = useMemo(() => buildFacultyDirectory(snapshot), [snapshot]);

  const resolveRoom = useMemo(() => {
    const exactMap = new Map<string, string>();
    const kindMap = new Map<string, string>();
    const subMap = new Map<string, string>();
    for (const s of [...snapshot.dailyRoutine, ...snapshot.weeklyRoutine]) {
      const r = s.room?.trim();
      if (!r || /^(?:-|n\/a|tba)$/i.test(r)) continue;
      const code = s.subjectShort.trim().toUpperCase();
      const kind = normalizeLectureKind(s.lectureType);
      exactMap.set(`${s.dayIndex}|${code}|${s.startMins}`, r);
      if (!kindMap.has(`${code}|${kind}`)) kindMap.set(`${code}|${kind}`, r);
      if (!subMap.has(code)) subMap.set(code, r);
    }
    return (slot: RoutineSlot): string => {
      const own = slot.room?.trim();
      if (own && !/^(?:-|n\/a|tba)$/i.test(own)) return own;
      const code = slot.subjectShort.trim().toUpperCase();
      const kind = normalizeLectureKind(slot.lectureType);
      return (
        exactMap.get(`${slot.dayIndex}|${code}|${slot.startMins}`) ||
        kindMap.get(`${code}|${kind}`) ||
        subMap.get(code) ||
        ''
      );
    };
  }, [snapshot.dailyRoutine, snapshot.weeklyRoutine]);

  const daySlots = useMemo<RoutineSlot[]>(() => {
    const base = snapshot.weeklyRoutine.filter((s) => s.dayIndex === selectedDay);
    return [...base].sort((a, b) => a.startMins - b.startMins);
  }, [snapshot.weeklyRoutine, selectedDay]);

  const subjectNameByShort = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of snapshot.academic.subjects) {
      const code = s.shortCode.trim().toUpperCase();
      if (code && s.fullName && !map.has(code)) {
        map.set(code, s.fullName);
      }
    }
    for (const s of subjects) {
      const code = s.shortCode.trim().toUpperCase();
      if (code && s.fullName && !map.has(code)) {
        map.set(code, s.fullName);
      }
    }
    for (const s of [...snapshot.weeklyRoutine, ...snapshot.dailyRoutine]) {
      const code = s.subjectShort.trim().toUpperCase();
      if (code && s.subjectName && !map.has(code)) {
        map.set(code, s.subjectName);
      }
    }
    return map;
  }, [snapshot.academic.subjects, snapshot.weeklyRoutine, snapshot.dailyRoutine, subjects]);

  // Match attendance logs for selectedDate onto the day's timeline slots and normalize extra logs
  const { timelineItems, hasAnyLog } = useMemo(() => {
    const logs = snapshot.dateLogs[selectedDate] ?? [];
    const used = new Set<number>();
    const items: Array<{
      key: string;
      slot: RoutineSlot;
      markedStatus?: 'Present' | 'Absent';
    }> = [];

    daySlots.forEach((slot, idx) => {
      const code = slot.subjectShort.trim().toUpperCase();
      const kind = normalizeLectureKind(slot.lectureType);
      let mIdx = logs.findIndex(
        (l, li) =>
          !used.has(li) &&
          l.subjectShort.trim().toUpperCase() === code &&
          normalizeLectureKind(l.lectureType) === kind,
      );
      if (mIdx === -1) {
        mIdx = logs.findIndex(
          (l, li) => !used.has(li) && l.subjectShort.trim().toUpperCase() === code,
        );
      }
      let markedStatus: 'Present' | 'Absent' | undefined;
      if (mIdx >= 0) {
        used.add(mIdx);
        markedStatus = logs[mIdx].status;
      }
      items.push({
        key: `slot-${slot.dayIndex}-${slot.index}-${slot.timeRange}-${slot.subjectShort}-${idx}`,
        slot,
        markedStatus,
      });
    });

    logs.forEach((log, li) => {
      if (used.has(li)) return;
      const parsedTime = parseTimeRange(log.timeRange);
      const codeUpper = log.subjectShort.trim().toUpperCase();
      const fullName = subjectNameByShort.get(codeUpper) || log.subjectShort;
      items.push({
        key: `extra-${log.index}-${log.timeRange}-${log.subjectShort}-${li}`,
        slot: {
          index: log.index,
          dayIndex: selectedDay,
          dayName: dateMeta.dayName,
          subjectShort: log.subjectShort,
          subjectName: fullName,
          timeRange: log.timeRange,
          startMins: parsedTime.startMins,
          endMins: parsedTime.endMins,
          lectureType: log.lectureType,
          faculty: log.facultyInitials || '',
          room: '',
        },
        markedStatus: log.status,
      });
    });

    items.sort(
      (a, b) =>
        (a.slot.startMins > 0 ? a.slot.startMins : 9999) -
          (b.slot.startMins > 0 ? b.slot.startMins : 9999) ||
        a.slot.index - b.slot.index,
    );

    return { timelineItems: items, hasAnyLog: logs.length > 0 };
  }, [
    snapshot.dateLogs,
    selectedDate,
    daySlots,
    subjectNameByShort,
    selectedDay,
    dateMeta.dayName,
  ]);

  const { live, next } = useMemo(() => {
    if (selectedDate !== todayIso) return { live: null, next: null };
    return getNextRoutineSlot(daySlots);
  }, [daySlots, selectedDate, todayIso]);

  // Bunk A: Impact-only Safe to Bunk Day Planner
  const bunkPlan = useMemo(() => {
    const subMap = new Map(subjects.map((s) => [s.shortCode.trim().toUpperCase(), s]));

    const items = daySlots.map((slot) => {
      const sub = subMap.get(slot.subjectShort.trim().toUpperCase());
      if (!sub || sub.total === 0) {
        return { slot, sub: null, safe: true, beforePct: 100, afterPct: 100, delta: 0 };
      }
      const beforePct = sub.portalPct;
      const afterPct = (sub.present / (sub.total + 1)) * 100;
      const delta = afterPct - beforePct;
      const safe = afterPct >= attendanceGoal;
      return { slot, sub, safe, beforePct, afterPct, delta };
    });

    const baseP =
      overallTotal > 0 ? overallPresent : subjects.reduce((acc, s) => acc + s.present, 0);
    const baseT =
      overallTotal > 0 ? overallTotal : subjects.reduce((acc, s) => acc + s.total, 0);
    const beforeTotalPct = baseT > 0 ? (baseP / baseT) * 100 : snapshot.overallPortalPct;
    const afterTotalPct =
      baseT > 0
        ? (baseP / (baseT + daySlots.length)) * 100
        : Math.max(0, beforeTotalPct - daySlots.length * 0.5);
    const totalDelta = afterTotalPct - beforeTotalPct;

    return { items, beforeTotalPct, afterTotalPct, totalDelta };
  }, [daySlots, subjects, overallPresent, overallTotal, attendanceGoal, snapshot.overallPortalPct]);

  const timeBands = useMemo(() => {
    const map = new Map<string, number>();
    for (const slot of snapshot.weeklyRoutine) {
      if (slot.dayIndex < 0 || slot.dayIndex > 6) continue;
      if (!map.has(slot.timeRange)) {
        map.set(slot.timeRange, slot.startMins);
      }
    }
    return [...map.entries()].sort((a, b) => a[1] - b[1]).map(([range]) => range);
  }, [snapshot.weeklyRoutine]);

  // Calendar grid cells for pop-out modal
  const calendarMeta = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const monthLabel = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ day: number; iso: string; hasLog: boolean } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const hasLog = (snapshot.dateLogs[iso]?.length ?? 0) > 0;
      cells.push({ day: d, iso, hasLog });
    }
    return { monthLabel, cells };
  }, [calYear, calMonth, snapshot.dateLogs]);

  const selectDateAndSync = (iso: string) => {
    setSelectedDate(iso);
    setCalOpen(false);
    if (viewMode === 'grid') setViewMode('cards');
    if (iso <= todayIso && !(iso in snapshot.dateLogs) && onFetchSingleDate) {
      setFetchingSingle(true);
      void onFetchSingleDate(iso).finally(() => setFetchingSingle(false));
    }
  };

  const openCalendarModal = () => {
    const y = Number(selectedDate.slice(0, 4));
    const m = Number(selectedDate.slice(5, 7)) - 1;
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 0 && m <= 11) {
      setCalYear(y);
      setCalMonth(m);
    }
    setCalOpen(true);
  };

  const shiftMonth = (delta: -1 | 1) => {
    let m = calMonth + delta;
    let y = calYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setCalYear(y);
    setCalMonth(m);
  };

  const isPastDate = selectedDate < todayIso;
  const isFutureDate = selectedDate > todayIso;
  const nowObj = new Date();
  const nowMins = nowObj.getHours() * 60 + nowObj.getMinutes();

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Controls Card */}
      <div className="spine-card p-3.5 sm:p-4 space-y-3">
        {/* Row 1: Full Date Heading (no lectures pill) + Day | Week grid */}
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm sm:text-base font-bold text-[var(--text-ink)] tnum truncate">
            {viewMode === 'grid' ? 'Weekly Schedule' : dateMeta.fullHeading}
          </h2>

          <div className="spine-segment shrink-0">
            <button
              type="button"
              aria-pressed={viewMode === 'cards'}
              onClick={() => setViewMode('cards')}
              className={`spine-seg-btn inline-flex items-center gap-1.5 ${
                viewMode === 'cards' ? 'active' : ''
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Day
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              className={`spine-seg-btn inline-flex items-center gap-1.5 ${
                viewMode === 'grid' ? 'active' : ''
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Week grid
            </button>
          </div>
        </div>

        {/* Row 2: Single-line Mon–Sun Day Filter Pills (No lecture counts) */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {DAYS.map((d) => {
            const weekDateIso = getIsoForWeekdayInCurrentWeek(d.idx, todayIso);
            const active = selectedDate === weekDateIso && viewMode === 'cards';
            const isToday = d.idx === todayDayIdx;
            return (
              <button
                key={d.idx}
                type="button"
                onClick={() => {
                  setSelectedDate(weekDateIso);
                  if (viewMode === 'grid') setViewMode('cards');
                }}
                aria-label={d.full}
                aria-pressed={active}
                className={`min-h-[38px] sm:min-h-[36px] rounded-[14px] sm:rounded-full px-1 sm:px-3 py-1.5 border transition-colors inline-flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-[var(--brand-spine)] text-[#101218] border-[var(--brand-spine)] shadow-sm font-bold'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)] font-semibold'
                }`}
              >
                {isToday && (
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      active ? 'bg-[#101218]' : 'bg-[var(--brand-spine)]'
                    }`}
                  />
                )}
                <span className="text-[11px] sm:text-xs leading-none">{d.short}</span>
              </button>
            );
          })}
        </div>

        {/* Row 3: Select Date (Pop-out Calendar) + Safe to Bunk */}
        {viewMode === 'cards' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={openCalendarModal}
              className="spine-control !rounded-full px-3.5 py-1.5 text-xs font-bold text-[var(--brand-text)] inline-flex items-center gap-1.5"
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>Select Date</span>
            </button>

            {bunkPlan.items.length > 0 && subjects.length > 0 && (
              <button
                type="button"
                aria-expanded={showBunkPlanner}
                onClick={() => setShowBunkPlanner((v) => !v)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                  showBunkPlanner
                    ? 'bg-[var(--brand-spine)] text-[#101218] border-[var(--brand-spine)]'
                    : 'bg-[var(--bg-inset)] text-[var(--text-ink)] border-[var(--border-rule)] hover:border-[var(--border-strong)]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>Safe to Bunk</span>
              </button>
            )}
          </div>
        )}

        {/* Bunk A: Impact-Only Safe to Bunk Drawer */}
        {showBunkPlanner && viewMode === 'cards' && bunkPlan.items.length > 0 && (
          <div className="spine-inset border border-[var(--border-rule)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--text-ink)] tnum">
                {dateMeta.fullHeading}
              </span>
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold tnum"
                style={{
                  color:
                    bunkPlan.afterTotalPct >= attendanceGoal
                      ? 'var(--status-safe)'
                      : 'var(--status-risk)',
                  backgroundColor:
                    bunkPlan.afterTotalPct >= attendanceGoal
                      ? 'var(--status-safe-bg)'
                      : 'var(--status-risk-bg)',
                }}
              >
                Total: {bunkPlan.beforeTotalPct.toFixed(1)}% → {bunkPlan.afterTotalPct.toFixed(1)}% (
                {bunkPlan.totalDelta.toFixed(1)}%)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {bunkPlan.items.map(({ slot, sub, safe, beforePct, afterPct, delta }, idx) => (
                <div
                  key={`${slot.subjectShort}-${slot.startMins}-${idx}`}
                  className="rounded-2xl bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-3 py-2.5 flex items-center justify-between gap-2 text-xs tnum"
                >
                  <span className="font-bold text-[var(--text-ink)] truncate">
                    {slot.subjectShort}
                  </span>
                  {sub ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-[var(--text-mute)]">
                        {beforePct.toFixed(1)}% → {afterPct.toFixed(1)}%
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                        style={{
                          color: safe ? 'var(--status-safe)' : 'var(--status-risk)',
                          backgroundColor: safe ? 'var(--status-safe-bg)' : 'var(--status-risk-bg)',
                        }}
                      >
                        {delta.toFixed(1)}%
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--text-mute)]">—</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {viewMode === 'cards' ? (
        timelineItems.length === 0 ? (
          <div className="spine-card p-7 text-center space-y-3">
            <CalendarDays className="mx-auto h-7 w-7 text-[var(--text-mute)]" />
            <div className="space-y-1">
              <div className="text-sm font-bold text-[var(--text-ink)]">
                No lectures on {dateMeta.fullHeading}
              </div>
              <p className="text-xs text-[var(--text-mute)]">
                Select another day to show the log.
              </p>
            </div>
            {selectedDate <= todayIso && onFetchSingleDate && (
              <button
                type="button"
                disabled={fetchingSingle}
                onClick={async () => {
                  setFetchingSingle(true);
                  await onFetchSingleDate(selectedDate);
                  setFetchingSingle(false);
                }}
                className="spine-control !rounded-full px-4 py-1.5 text-xs font-semibold text-[var(--brand-spine)] inline-flex items-center gap-1.5"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                <span>{fetchingSingle ? 'Checking ERP…' : 'Fetch date log'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {timelineItems.map(({ key, slot, markedStatus }, idx) => {
              const isLive = live === slot;
              const isNext = next === slot;
              const isLast = idx === timelineItems.length - 1;
              const durationMins = Math.max(0, slot.endMins - slot.startMins);
              const isSlotEnded =
                isPastDate || (selectedDate === todayIso && slot.endMins > 0 && slot.endMins <= nowMins);

              const nextSlot = idx < timelineItems.length - 1 ? timelineItems[idx + 1].slot : null;
              const gapMins =
                nextSlot && slot.endMins > 0 && nextSlot.startMins > 0
                  ? nextSlot.startMins - slot.endMins
                  : 0;
              const hasBreakAfter = gapMins > 15;

              const timeParts = slot.timeRange.split(/\s*(?:to|-|–)\s*/i);
              const startLabel =
                slot.startMins > 0
                  ? formatMins24h(slot.startMins)
                  : (timeParts[0] || slot.timeRange).trim();
              const endLabel =
                slot.endMins > 0 ? formatMins24h(slot.endMins) : (timeParts[1] || '').trim();

              const subjectTitle =
                slot.subjectName.trim().toUpperCase() === slot.subjectShort.trim().toUpperCase()
                  ? slot.subjectName
                  : toTitleCase(slot.subjectName);

              const resolvedFac = sanitizeFacultyName(
                resolveFacultyName(
                  slot.subjectShort,
                  slot.faculty,
                  facultyDir,
                  undefined,
                  slot.subjectName,
                ),
              );
              const facultyDisplay = resolvedFac && resolvedFac !== 'Faculty' ? resolvedFac : '';

              return (
                <div key={key}>
                  <div className="flex gap-3 items-stretch">
                    {/* Left Timeline Rail */}
                    <div className="w-[48px] sm:w-[54px] shrink-0 flex flex-col items-end pt-3 tnum">
                      <span
                        className={`text-xs font-bold leading-none ${
                          isLive ? 'text-[#2D46C9] dark:text-[#6F8BFF]' : 'text-[var(--text-ink)]'
                        }`}
                      >
                        {startLabel}
                      </span>
                      {endLabel && (
                        <span className="text-[10.5px] text-[var(--text-mute)] mt-1 leading-none">
                          {endLabel}
                        </span>
                      )}
                      {!isLast && (
                        <div
                          aria-hidden="true"
                          className={`w-[2px] flex-1 mt-2 mr-1 rounded-full ${
                            isLive ? 'bg-[#2D46C9]' : 'bg-[var(--border-rule)]'
                          }`}
                        />
                      )}
                    </div>

                    {/* Right Lecture Glass Card */}
                    <article
                      className={`spine-card flex-1 min-w-0 !rounded-[22px] p-3.5 sm:p-4 space-y-2 ${
                        isLive ? 'ring-1 ring-[#2D46C9]/80' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--bg-inset)] text-[var(--text-ink)] border border-[var(--border-rule)]">
                            {slot.subjectShort}
                          </span>
                          {markedStatus ? (
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
                              style={{
                                color:
                                  markedStatus === 'Present'
                                    ? 'var(--status-safe)'
                                    : 'var(--status-risk)',
                                backgroundColor:
                                  markedStatus === 'Present'
                                    ? 'var(--status-safe-bg)'
                                    : 'var(--status-risk-bg)',
                              }}
                            >
                              {markedStatus}
                            </span>
                          ) : isLive ? (
                            <>
                              <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-[#2D46C9] text-white">
                                Live
                              </span>
                              <span className="rounded-full px-2 py-0.5 text-[10.5px] font-medium bg-[var(--bg-inset)] text-[var(--text-mute)]">
                                Unmarked
                              </span>
                            </>
                          ) : isNext ? (
                            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                              Up next
                            </span>
                          ) : isSlotEnded ? (
                            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-medium bg-[var(--bg-inset)] text-[var(--text-mute)]">
                              Unmarked
                            </span>
                          ) : isFutureDate ? (
                            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-medium bg-[var(--bg-inset)] text-[var(--text-mute)]">
                              Scheduled
                            </span>
                          ) : (
                            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-medium bg-[var(--bg-inset)] text-[var(--text-secondary)]">
                              Upcoming
                            </span>
                          )}
                        </div>
                        {durationMins > 0 && (
                          <span className="tnum text-[11px] font-semibold text-[var(--text-mute)] shrink-0">
                            {durationMins} min
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--text-ink)] break-words">
                        {subjectTitle}
                      </h3>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-[11.5px] text-[var(--text-mute)]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] shrink-0">
                          <MapPin className="h-3.5 w-3.5 text-[var(--brand-spine)] shrink-0" />
                          <span>{resolveRoom(slot) || '—'}</span>
                        </span>
                        {facultyDisplay && (
                          <span className="inline-flex items-center gap-1.5 min-w-0" title={facultyDisplay}>
                            <User className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{facultyDisplay}</span>
                          </span>
                        )}
                      </div>
                    </article>
                  </div>

                  {hasBreakAfter && nextSlot && (
                    <div className="pl-[60px] sm:pl-[66px] pt-2.5">
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-3 py-1 text-[11px] font-semibold text-[var(--text-mute)] tnum">
                        <Coffee className="h-3.5 w-3.5 text-[var(--brand-spine)] shrink-0" />
                        <span>
                          Break · {formatMins24h(slot.endMins)} – {formatMins24h(nextSlot.startMins)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isPastDate && !hasAnyLog && onFetchSingleDate && (
              <div className="spine-card p-3.5 flex items-center justify-between gap-3 text-xs text-[var(--text-mute)]">
                <span>No attendance marks cached for {formatDateDdMmYyyy(selectedDate)}.</span>
                <button
                  type="button"
                  disabled={fetchingSingle}
                  onClick={async () => {
                    setFetchingSingle(true);
                    await onFetchSingleDate(selectedDate);
                    setFetchingSingle(false);
                  }}
                  className="spine-control !rounded-full px-3 py-1 text-xs font-semibold text-[var(--brand-spine)] shrink-0"
                >
                  {fetchingSingle ? 'Fetching…' : 'Fetch log'}
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        <div data-no-tab-swipe className="spine-card p-4 overflow-x-auto glass-scrollbar">
          {timeBands.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-mute)]">
              Weekly timetable grid data is empty.
            </div>
          ) : (
            <table className="w-full min-w-[840px] border-separate border-spacing-2 text-left text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-2 text-xs font-semibold text-[var(--text-mute)]">Time</th>
                  {DAYS.map((d) => (
                    <th
                      key={d.idx}
                      className={`px-2 py-2 text-xs font-bold ${
                        d.idx === todayDayIdx ? 'text-[var(--brand-spine)]' : 'text-[var(--text-ink)]'
                      }`}
                    >
                      {d.short}
                      {d.idx === todayDayIdx ? ' (Today)' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {timeBands.map((band) => (
                  <tr key={band}>
                    <td className="tnum align-top whitespace-nowrap px-2 py-2 text-xs font-semibold text-[var(--text-ink)]">
                      {band}
                    </td>
                    {DAYS.map((d) => {
                      const matches = snapshot.weeklyRoutine.filter(
                        (s) => s.dayIndex === d.idx && s.timeRange === band,
                      );
                      return (
                        <td key={d.idx} className="align-top">
                          {matches.length === 0 ? (
                            <div className="h-14 rounded-[18px] border border-dashed border-[var(--border-rule)] opacity-50" />
                          ) : (
                            <div className="space-y-1.5">
                              {matches.map((m, idx) => {
                                const spanMin = Math.max(0, m.endMins - m.startMins);
                                return (
                                  <div
                                    key={`${m.subjectShort}-${idx}`}
                                    className={`spine-inset overflow-hidden border border-[var(--border-rule)] flex items-stretch ${
                                      spanMin >= 85 ? 'min-h-[76px]' : 'min-h-[54px]'
                                    }`}
                                  >
                                    <div
                                      className="w-1 shrink-0"
                                      style={{ backgroundColor: 'var(--border-strong)' }}
                                    />
                                    <div className="p-2 min-w-0 flex-1 space-y-0.5">
                                      <div className="font-bold text-[var(--text-ink)] truncate">
                                        {m.subjectShort}
                                      </div>
                                      <div className="truncate text-[11px] text-[var(--text-mute)]">
                                        {resolveRoom(m) || '—'}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Centered Pop-out Calendar Modal via Portal */}
      {calOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select date for schedule and lecture log"
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCalOpen(false);
            }}
          >
            <div
              ref={calDialogRef}
              className="tour-modal-pop glass-popover w-full max-w-[340px] max-h-[85dvh] overflow-y-auto p-5 space-y-4 glass-scrollbar"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="w-8 h-8 rounded-full spine-inset border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-ink)]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-display text-sm font-bold text-[var(--text-ink)]">
                  {calendarMeta.monthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="w-8 h-8 rounded-full spine-inset border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-ink)]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-semibold text-[var(--text-mute)]">
                <span>Mo</span>
                <span>Tu</span>
                <span>We</span>
                <span>Th</span>
                <span>Fr</span>
                <span>Sa</span>
                <span>Su</span>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-xs tnum">
                {calendarMeta.cells.map((cell, idx) => {
                  if (!cell) return <span key={`empty-${idx}`} />;
                  const isSelected = cell.iso === selectedDate;
                  const isTodayCell = cell.iso === todayIso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => selectDateAndSync(cell.iso)}
                      className={`h-9 rounded-full flex flex-col items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-[var(--brand-spine)] text-[#101218] font-bold'
                          : isTodayCell
                            ? 'border border-[var(--brand-spine)] text-[var(--brand-spine)] font-bold'
                            : 'text-[var(--text-ink)] hover:bg-[var(--bg-inset)]'
                      }`}
                    >
                      <span>{cell.day}</span>
                      {cell.hasLog && !isSelected && (
                        <span className="w-1 h-1 rounded-full bg-[var(--brand-spine)] -mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-rule)] text-xs">
                <button
                  type="button"
                  onClick={() => selectDateAndSync(todayIso)}
                  className="font-bold text-[var(--brand-spine)] hover:underline"
                >
                  Jump to Today
                </button>
                <button
                  type="button"
                  onClick={() => setCalOpen(false)}
                  className="spine-control !rounded-full px-3.5 py-1.5 font-semibold text-[var(--text-ink)]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
