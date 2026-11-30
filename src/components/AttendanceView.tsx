'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  MapPin,
  RotateCcw,
  UserRound,
} from 'lucide-react';
import {
  buildFacultyDirectory,
  computeAttendanceStats,
  countMissingDates,
  normalizeLectureKind,
  resolveFacultyName,
  sanitizeFacultyName,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import type { TrendPoint } from '@/lib/attendance-math';
import { formatDateDdMm, formatDateDdMmYyyy, formatPct } from '@/lib/format';
import { RingGauge, SubjectBarChart, TrendAreaChart } from '@/components/Charts';
import { CountUp } from '@/components/CountUp';
import { ScrollRevealCard } from '@/components/ScrollReveal';
import { SubjectCard } from '@/components/SubjectCard';
import type { PortalSnapshot, SubjectAttendance } from '@/types/portal';

interface AttendanceViewProps {
  snapshot: PortalSnapshot;
  subjects: SubjectAttendance[];
  trend: TrendPoint[];
  overallPresent: number;
  overallTotal: number;
  historyComplete?: boolean;
  goalPct: number;
  semesterStart: string;
  isDark?: boolean;
  animateKey?: number | string;
  onFetchSingleDate: (dateIso: string) => Promise<void>;
}

interface MergedLectureRow {
  key: string;
  shortCode: string;
  timeRange: string;
  room: string;
  faculty: string;
  status: 'Present' | 'Absent' | 'Scheduled' | 'Unmarked';
}

/**
 * Attendance View:
 * - Standing Overview (Attended, Missed, Held, Days X/Y)
 * - Lecture Log (full faculty name, responsive calendar button, 4 prev + Today + 3 upcoming)
 * - Subject-Wise Attendance (with Theory/Lab filter) & Attendance Progress (dynamic scrub delta)
 * - Neutral 26px Squircle Subject Cards
 */
export function AttendanceView({
  snapshot,
  subjects,
  trend,
  overallPresent,
  overallTotal,
  historyComplete,
  goalPct,
  semesterStart,
  isDark = false,
  animateKey,
  onFetchSingleDate,
}: AttendanceViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(), []);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const activeLogDates = useMemo(
    () =>
      Object.keys(snapshot.dateLogs)
        .filter((d) =>
          (snapshot.dateLogs[d] ?? []).some(
            (l) => l.status === 'Present' || l.status === 'Absent',
          ),
        )
        .sort()
        .reverse(),
    [snapshot.dateLogs],
  );

  // Total days elapsed from semesterStart (or earliest log date if earlier) to today
  const totalDaysElapsed = useMemo(() => {
    const earliestLog = activeLogDates[activeLogDates.length - 1];
    const startIso =
      earliestLog && (!semesterStart || earliestLog < semesterStart)
        ? earliestLog
        : semesterStart || earliestLog || todayIso;

    const startMs = new Date(`${startIso}T12:00:00`).getTime();
    const endMs = new Date(`${todayIso}T12:00:00`).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      return Math.max(1, activeLogDates.length);
    }
    return Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  }, [activeLogDates, semesterStart, todayIso]);

  const upcomingDates = useMemo(() => {
    const out: string[] = [];
    const base = new Date(`${todayIso}T12:00:00`);
    for (let i = 1; i <= 3; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      out.push(toLocalIsoDate(d));
    }
    return out;
  }, [todayIso]);

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [fetchingSingle, setFetchingSingle] = useState(false);
  const [focusedCode, setFocusedCode] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<'live' | 'erp'>('live');
  const [simMap, setSimMap] = useState<Record<string, { p: number; a: number }>>({});

  const simTotals = useMemo(() => {
    let addP = 0;
    let addA = 0;
    let subjectCount = 0;
    for (const v of Object.values(simMap)) {
      addP += v.p;
      addA += v.a;
      if (v.p > 0 || v.a > 0) subjectCount += 1;
    }
    return { addP, addA, subjectCount, active: addP > 0 || addA > 0 };
  }, [simMap]);

  const todayAdjustments = useMemo(() => {
    const todayLogs = snapshot.dateLogs[todayIso] ?? [];
    let p = 0;
    let t = 0;
    const bySub = new Map<string, { p: number; t: number }>();
    for (const log of todayLogs) {
      if (log.status !== 'Present' && log.status !== 'Absent') continue;
      const isP = log.status === 'Present' ? 1 : 0;
      p += isP;
      t += 1;
      const key = `${log.subjectShort.trim().toUpperCase()}__${normalizeLectureKind(log.lectureType)}`;
      const cur = bySub.get(key) ?? { p: 0, t: 0 };
      cur.p += isP;
      cur.t += 1;
      bySub.set(key, cur);
    }
    return { p, t, bySub };
  }, [snapshot.dateLogs, todayIso]);

  const displaySubjects = useMemo(() => {
    if (dataSource === 'live') return subjects;
    return subjects.map((s) => {
      const adj = todayAdjustments.bySub.get(`${s.shortCode.trim().toUpperCase()}__${s.type}`);
      const present = adj ? Math.max(0, s.present - adj.p) : s.present;
      const total = adj ? Math.max(0, s.total - adj.t) : s.total;
      return { ...s, present, total };
    });
  }, [dataSource, subjects, todayAdjustments]);

  const fullHistorySynced =
    historyComplete ??
    (countMissingDates(snapshot.dateLogs, semesterStart, todayIso) === 0 && overallTotal > 0);

  const sourcePresent =
    dataSource === 'erp'
      ? Math.max(0, overallPresent - todayAdjustments.p)
      : overallPresent;
  const sourceTotal =
    dataSource === 'erp'
      ? Math.max(0, overallTotal - todayAdjustments.t)
      : overallTotal;
  const sourceDaysElapsed =
    dataSource === 'erp' ? Math.max(0, totalDaysElapsed - 1) : totalDaysElapsed;
  const sourceDaysHeld =
    dataSource === 'erp'
      ? activeLogDates.filter((d) => d < todayIso).length
      : activeLogDates.length;

  const baseOverallPresent = sourcePresent;
  const baseOverallTotal = sourceTotal;

  const baseOverallPct =
    dataSource === 'erp'
      ? snapshot.overallPortalPct
      : fullHistorySynced && baseOverallTotal > 0
        ? (baseOverallPresent / baseOverallTotal) * 100
        : snapshot.overallPortalPct;

  const simFallbackTotal = baseOverallTotal > 0 ? baseOverallTotal : 450;
  const simFallbackPresent =
    baseOverallTotal > 0
      ? baseOverallPresent
      : Math.round((snapshot.overallPortalPct / 100) * simFallbackTotal);

  const effectivePresent = baseOverallPresent + simTotals.addP;
  const effectiveTotal = baseOverallTotal + simTotals.addP + simTotals.addA;
  const effectiveOverallPct =
    dataSource === 'erp' && !simTotals.active
      ? snapshot.overallPortalPct
      : simTotals.active
        ? ((simFallbackPresent + simTotals.addP) /
            (simFallbackTotal + simTotals.addP + simTotals.addA)) *
          100
        : fullHistorySynced
          ? effectiveTotal > 0
            ? (effectivePresent / effectiveTotal) * 100
            : snapshot.overallPortalPct
          : snapshot.overallPortalPct;

  const simDeltaPct = simTotals.active ? effectiveOverallPct - baseOverallPct : 0;

  const overallStats =
    dataSource === 'erp' && !simTotals.active
      ? {
          ...computeAttendanceStats(effectivePresent, effectiveTotal, goalPct),
          pct: snapshot.overallPortalPct,
          status: (snapshot.overallPortalPct >= goalPct + 5
            ? 'safe'
            : snapshot.overallPortalPct >= goalPct
              ? 'warning'
              : 'critical') as 'safe' | 'warning' | 'critical',
        }
      : fullHistorySynced || simTotals.active
        ? computeAttendanceStats(effectivePresent, effectiveTotal, goalPct)
        : {
            pct: snapshot.overallPortalPct,
            missed: 0,
            safeToSkip: 0,
            mustAttend: 0,
            status: (snapshot.overallPortalPct >= goalPct + 5
              ? 'safe'
              : snapshot.overallPortalPct >= goalPct
                ? 'warning'
                : 'critical') as 'safe' | 'warning' | 'critical',
          };

  const barData = useMemo(
    () =>
      displaySubjects.map((s) => {
        const useLiveCalc = dataSource === 'live' && fullHistorySynced && s.total > 0;
        const st = useLiveCalc
          ? computeAttendanceStats(s.present, s.total, goalPct)
          : {
              pct: s.portalPct,
              status: (s.portalPct >= goalPct + 5
                ? 'safe'
                : s.portalPct >= goalPct
                  ? 'warning'
                  : 'critical') as 'safe' | 'warning' | 'critical',
            };
        return {
          shortCode: s.shortCode,
          fullName: s.fullName,
          type: s.type,
          pct: st.pct,
          present: fullHistorySynced ? s.present : 0,
          total: fullHistorySynced ? s.total : 0,
          status: st.status,
        };
      }),
    [displaySubjects, goalPct, fullHistorySynced, dataSource],
  );

  const facultyDirectory = useMemo(() => buildFacultyDirectory(snapshot), [snapshot]);

  const activeDate = selectedDate || todayIso;

  const mergedLectures = useMemo<MergedLectureRow[]>(() => {
    const dayLogs = snapshot.dateLogs[activeDate] ?? [];
    const jsDay = new Date(`${activeDate}T12:00:00`).getDay();
    const routineForDay = snapshot.weeklyRoutine
      .filter((s) => s.dayIndex === jsDay)
      .sort((a, b) => a.startMins - b.startMins);

    const usedLogIndices = new Set<number>();
    const rows: MergedLectureRow[] = [];

    routineForDay.forEach((slot, idx) => {
      const slotShort = slot.subjectShort.trim().toUpperCase();
      const slotKind = normalizeLectureKind(slot.lectureType);

      let matchIdx = dayLogs.findIndex(
        (l, li) =>
          !usedLogIndices.has(li) &&
          l.subjectShort.trim().toUpperCase() === slotShort &&
          normalizeLectureKind(l.lectureType) === slotKind,
      );
      if (matchIdx === -1) {
        matchIdx = dayLogs.findIndex(
          (l, li) =>
            !usedLogIndices.has(li) &&
            l.subjectShort.trim().toUpperCase() === slotShort,
        );
      }

      const matched = matchIdx >= 0 ? dayLogs[matchIdx] : null;
      if (matchIdx >= 0) usedLogIndices.add(matchIdx);

      const resolvedFaculty = sanitizeFacultyName(
        resolveFacultyName(
          slot.subjectShort,
          matched?.facultyInitials || slot.faculty || '',
          facultyDirectory,
          undefined,
          slot.subjectName,
        ),
      );

      rows.push({
        key: `${activeDate}-slot-${slot.index}-${idx}-${slotShort}`,
        shortCode: slot.subjectShort,
        timeRange: matched?.timeRange || slot.timeRange,
        room: slot.room || '',
        faculty: resolvedFaculty === 'Faculty' ? '' : resolvedFaculty,
        status: matched
          ? matched.status
          : activeDate > todayIso
            ? 'Scheduled'
            : 'Unmarked',
      });
    });

    dayLogs.forEach((log, li) => {
      if (usedLogIndices.has(li)) return;
      const short = log.subjectShort.trim().toUpperCase();
      const resolvedFaculty = sanitizeFacultyName(
        resolveFacultyName(
          log.subjectShort,
          log.facultyInitials || '',
          facultyDirectory,
        ),
      );
      rows.push({
        key: `${activeDate}-extra-${log.index}-${li}-${short}`,
        shortCode: log.subjectShort,
        timeRange: log.timeRange,
        room: '',
        faculty: resolvedFaculty === 'Faculty' ? '' : resolvedFaculty,
        status: log.status,
      });
    });

    return rows;
  }, [activeDate, facultyDirectory, snapshot.dateLogs, snapshot.weeklyRoutine, todayIso]);

  const markedCount = useMemo(
    () => mergedLectures.filter((r) => r.status === 'Present' || r.status === 'Absent').length,
    [mergedLectures],
  );

  const openCalendarPicker = () => {
    const input = dateInputRef.current;
    if (!input) return;
    try {
      const pickerInput = input as HTMLInputElement & { showPicker?: () => void };
      if (typeof pickerInput.showPicker === 'function') {
        pickerInput.showPicker();
      } else {
        input.focus();
        input.click();
      }
    } catch {
      input.focus();
      input.click();
    }
  };

  const quickDatePills = useMemo(() => {
    const pastFour = activeLogDates.filter((d) => d < todayIso).slice(0, 4);
    return Array.from(new Set([...pastFour, todayIso, ...upcomingDates])).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [todayIso, upcomingDates, activeLogDates]);

  return (
    <div className="space-y-6">
      {/* Sticky Top What-If Morph Strip */}
      {simTotals.active && (
        <div
          role="region"
          aria-label="Live simulated attendance"
          className="whatif-strip whatif-strip-enter sticky top-[calc(72px+env(safe-area-inset-top,0px))] z-20 rounded-2xl px-3.5 py-2.5 sm:px-4 text-white flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 tnum">
            <span className="h-2 w-2 rounded-full bg-[var(--brand-spine)] animate-pulse shrink-0" />
            <span className="text-xs font-semibold text-white/75 shrink-0">Live:</span>
            <span className="hidden sm:inline text-xs text-white/50 line-through shrink-0">
              {formatPct(baseOverallPct)}%
            </span>
            <span className="text-sm font-extrabold font-display text-white shrink-0">
              {formatPct(effectiveOverallPct)}%
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-bold shrink-0"
              style={{
                color: simDeltaPct >= 0 ? 'var(--status-safe)' : 'var(--status-risk)',
                backgroundColor:
                  simDeltaPct >= 0
                    ? 'rgba(74, 222, 128, 0.18)'
                    : 'rgba(248, 113, 113, 0.18)',
              }}
            >
              {simDeltaPct >= 0 ? '+' : ''}
              {formatPct(simDeltaPct)}%
            </span>
            <span className="hidden md:inline text-[11px] font-medium text-white/65 truncate">
              (+{simTotals.addP}P / +{simTotals.addA}A · {simTotals.subjectCount}{' '}
              {simTotals.subjectCount === 1 ? 'subject' : 'subjects'})
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSimMap({})}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-white/[0.12] hover:bg-white/20 border border-white/15 px-3 py-1 text-xs font-bold text-white transition-colors"
          >
            <RotateCcw className="h-3 w-3 text-[var(--brand-spine)]" />
            Reset
          </button>
        </div>
      )}

      {/* 1. Overall Standing Summary */}
      <section className="spine-card p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
        <div className="flex items-center justify-between xl:justify-start gap-4 sm:gap-6 min-w-0">
          <RingGauge
            value={effectiveOverallPct}
            size={124}
            strokeWidth={11}
            status={overallStats.status}
            decimals={2}
            animateKey={animateKey}
          />

          <div className="flex-1 xl:flex-initial min-w-0 flex flex-col items-end xl:items-start text-right xl:text-left space-y-2.5 sm:space-y-3">
            <h2 className="text-xl sm:text-2xl xl:text-xl font-extrabold font-display text-[var(--text-ink)] leading-tight tracking-tight">
              {overallStats.pct >= goalPct ? (
                fullHistorySynced || simTotals.active ? (
                  <>
                    Safe to miss{' '}
                    <CountUp value={overallStats.safeToSkip} replayKey={animateKey} />{' '}
                    {overallStats.safeToSkip === 1 ? 'lecture' : 'lectures'}
                  </>
                ) : (
                  `Above ${goalPct}% goal`
                )
              ) : fullHistorySynced || simTotals.active ? (
                goalPct >= 100 ? (
                  `${Math.max(0, effectiveTotal - effectivePresent)} missed`
                ) : (
                  <>
                    Attend next{' '}
                    <CountUp value={overallStats.mustAttend} replayKey={animateKey} />{' '}
                    {overallStats.mustAttend === 1 ? 'lecture' : 'lectures'}
                  </>
                )
              ) : (
                `Below ${goalPct}% goal`
              )}
            </h2>

            <div className="flex flex-wrap items-center justify-end xl:justify-start gap-2">
              <div className="spine-segment" role="group" aria-label="Attendance data source">
                <button
                  type="button"
                  data-active={dataSource === 'live'}
                  onClick={() => setDataSource('live')}
                  className={`spine-seg-btn ${dataSource === 'live' ? 'active' : ''}`}
                >
                  Live
                </button>
                <button
                  type="button"
                  data-active={dataSource === 'erp'}
                  onClick={() => setDataSource('erp')}
                  className={`spine-seg-btn ${dataSource === 'erp' ? 'active' : ''}`}
                >
                  ERP
                </button>
              </div>

              <span className="rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] tnum">
                Goal {goalPct}%
              </span>

              {simTotals.active && (
                <span className="rounded-full px-3 py-1 text-xs font-semibold tnum bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                  +{simTotals.addP}P / +{simTotals.addA}A
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 4-Tile Metric Strip: Attended, Missed, Held, Days (X/Y) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 xl:shrink-0">
          <div className="spine-inset p-3.5 text-center border border-[var(--border-rule)]">
            <div className="text-[11px] font-medium text-[var(--text-mute)]">Attended</div>
            <div className="mt-1 text-xl font-bold font-display tnum" style={{ color: 'var(--status-safe)' }}>
              {fullHistorySynced || simTotals.active ? (
                <CountUp value={effectivePresent} replayKey={animateKey} />
              ) : (
                '—'
              )}
            </div>
          </div>
          <div className="spine-inset p-3.5 text-center border border-[var(--border-rule)]">
            <div className="text-[11px] font-medium text-[var(--text-mute)]">Missed</div>
            <div className="mt-1 text-xl font-bold font-display tnum" style={{ color: 'var(--status-risk)' }}>
              {fullHistorySynced || simTotals.active ? (
                <CountUp
                  value={Math.max(0, effectiveTotal - effectivePresent)}
                  replayKey={animateKey}
                />
              ) : (
                '—'
              )}
            </div>
          </div>
          <div className="spine-inset p-3.5 text-center border border-[var(--border-rule)]">
            <div className="text-[11px] font-medium text-[var(--text-mute)]">Held</div>
            <div className="mt-1 text-xl font-bold font-display tnum text-[var(--text-ink)]">
              {fullHistorySynced || simTotals.active ? (
                <CountUp value={effectiveTotal} replayKey={animateKey} />
              ) : (
                '—'
              )}
            </div>
          </div>
          <div className="spine-inset p-3.5 text-center border border-[var(--border-rule)]">
            <div className="text-[11px] font-medium text-[var(--text-mute)]">Days</div>
            <div className="mt-1 text-xl font-bold font-display tnum text-[var(--brand-spine)]">
              <CountUp value={sourceDaysHeld} replayKey={animateKey} />/
              <CountUp value={sourceDaysElapsed} replayKey={animateKey} />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Lecture Log (Above Subject-Wise Attendance & Attendance Progress) */}
      <section className="spine-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)]">
              Lecture Log
            </h3>
            <span className="rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-3 py-1 text-xs tnum font-semibold text-[var(--text-secondary)]">
              {formatDateDdMmYyyy(activeDate)}
            </span>
            {mergedLectures.length > 0 && (
              <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-semibold tnum text-[var(--brand-spine)]">
                {mergedLectures.length} {mergedLectures.length === 1 ? 'lecture' : 'lectures'}
                {markedCount > 0 ? ` · ${markedCount} marked` : ''}
              </span>
            )}
          </div>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={openCalendarPicker}
              aria-label="Pick lecture log date"
              title="Select date"
              className="spine-control h-9 w-9 inline-flex items-center justify-center text-[var(--brand-spine)] hover:border-[var(--brand-spine)]"
            >
              <Calendar className="h-4 w-4" />
            </button>
            <input
              ref={dateInputRef}
              type="date"
              value={activeDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              aria-label="Pick lecture log date"
              className="absolute inset-0 h-full w-full opacity-0 cursor-pointer z-10"
            />
          </div>
        </div>

        {/* Date strip (4 previous, Today, 3 upcoming) */}
        <div
          data-no-tab-swipe
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
        >
          {quickDatePills.map((d) => {
            const active = d === activeDate;
            const label = d === todayIso ? 'Today' : formatDateDdMm(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`shrink-0 tnum rounded-full px-3 py-1 text-xs font-medium min-h-[32px] border transition-colors ${
                  active
                    ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)] font-semibold'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {mergedLectures.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {mergedLectures.map((row) => {
              const pillStyle =
                row.status === 'Present'
                  ? { color: 'var(--status-safe)', backgroundColor: 'var(--status-safe-bg)' }
                  : row.status === 'Absent'
                    ? { color: 'var(--status-risk)', backgroundColor: 'var(--status-risk-bg)' }
                    : row.status === 'Scheduled'
                      ? { color: 'var(--brand-spine)', backgroundColor: 'var(--brand-soft)' }
                      : { color: 'var(--text-mute)', backgroundColor: 'var(--bg-paper)' };

              const stripeColor =
                row.status === 'Present'
                  ? 'var(--status-safe-fill)'
                  : row.status === 'Absent'
                    ? 'var(--status-risk-fill)'
                    : 'var(--border-strong)';

              return (
                <div
                  key={row.key}
                  className="spine-inset overflow-hidden border border-[var(--border-rule)] flex items-stretch"
                >
                  <div className="w-1 shrink-0" style={{ backgroundColor: stripeColor }} />
                  <div className="flex-1 px-3.5 py-3 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-[var(--text-ink)] truncate">
                        {row.shortCode}
                      </span>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={pillStyle}
                      >
                        {row.status}
                      </span>
                    </div>

                    <div className="space-y-1 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[var(--text-secondary)] tnum font-medium">
                        <span>{row.timeRange}</span>
                        {row.room && (
                          <span className="inline-flex items-center gap-1 text-[var(--text-mute)]">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {row.room}
                          </span>
                        )}
                      </div>
                      {row.faculty && (
                        <div className="flex items-center gap-1.5 text-[var(--text-mute)] truncate">
                          <UserRound className="h-3 w-3 shrink-0" />
                          <span className="truncate">{row.faculty}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="spine-inset p-4 border border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-mute)]">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" />
              {activeDate > todayIso
                ? `No lectures scheduled on ${formatDateDdMmYyyy(activeDate)}.`
                : `No lectures logged on ${formatDateDdMmYyyy(activeDate)}.`}
            </span>
            {activeDate <= todayIso && (
              <button
                type="button"
                disabled={fetchingSingle}
                onClick={async () => {
                  setFetchingSingle(true);
                  await onFetchSingleDate(activeDate);
                  setFetchingSingle(false);
                }}
                className="spine-control px-3 py-1.5 text-xs font-semibold text-[var(--brand-spine)]"
              >
                {fetchingSingle ? 'Checking…' : 'Fetch date'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Subject-Wise Attendance & Attendance Progress Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section className="spine-card p-5 xl:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--text-ink)]">
              Subject-Wise Attendance
            </h3>
          </div>
          <SubjectBarChart
            data={barData}
            goalPct={goalPct}
            isDark={isDark}
            animateKey={animateKey}
            onSelectSubject={(code) => {
              setFocusedCode(code);
              document
                .getElementById(`subject-card-${code}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          />
        </section>

        <section className="spine-card p-5 xl:col-span-5">
          <TrendAreaChart points={trend} goalPct={goalPct} isDark={isDark} animateKey={animateKey} />
        </section>
      </div>

      {/* 4. Subjects Grid (Smooth left-middle GPU reveal while scrolling) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--text-ink)]">
            Subjects ({displaySubjects.length})
          </h3>
          {focusedCode && (
            <button
              type="button"
              onClick={() => setFocusedCode(null)}
              className="text-xs font-semibold text-[var(--brand-spine)] hover:underline"
            >
              Clear focus ({focusedCode})
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
          {displaySubjects.map((sub) => (
            <ScrollRevealCard key={sub.shortCode} className="h-full">
              <SubjectCard
                subject={sub}
                goalPct={goalPct}
                highlighted={focusedCode === sub.shortCode}
                useFullCounts={fullHistorySynced}
                overallPresent={sourcePresent}
                overallTotal={sourceTotal}
                overallPortalPct={snapshot.overallPortalPct}
                animateKey={animateKey}
                simDelta={simMap[sub.shortCode]}
                onSimDelta={(code, p, a) =>
                  setSimMap((prev) => {
                    if (p <= 0 && a <= 0) {
                      if (!(code in prev)) return prev;
                      const next = { ...prev };
                      delete next[code];
                      return next;
                    }
                    return { ...prev, [code]: { p, a } };
                  })
                }
              />
            </ScrollRevealCard>
          ))}
        </div>
      </section>
    </div>
  );
}
