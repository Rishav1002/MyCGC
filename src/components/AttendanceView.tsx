'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ClipboardCheck, RotateCcw } from 'lucide-react';
import {
  computeAttendanceStats,
  countMissingDates,
  deriveSubjectsAndTrend,
  getSemesterNumber,
  hasEndSemExamsFinished,
  normalizeLectureKind,
  normalizeSemesterLabel,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import type { TrendPoint } from '@/lib/attendance-math';
import { formatDateDdMmYyyy, formatPct } from '@/lib/format';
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
  onArchiveSemester?: (label?: string) => void;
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
  onArchiveSemester,
}: AttendanceViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(), []);
  const [selectedArchiveKey, setSelectedArchiveKey] = useState<string | null>(null);

  const currentSemLabel =
    normalizeSemesterLabel(snapshot.identity.semester) ||
    snapshot.identity.semester ||
    'Current Sem';
  const currentSemNormKey = (
    normalizeSemesterLabel(currentSemLabel) || currentSemLabel
  )
    .trim()
    .toLowerCase();

  const currentSemArchive = useMemo(() => {
    const map = snapshot.semesterArchives ?? {};
    for (const [k, rec] of Object.entries(map)) {
      const kNorm = (normalizeSemesterLabel(rec.semester || k) || k)
        .trim()
        .toLowerCase();
      if (kNorm === currentSemNormKey) return rec;
    }
    return null;
  }, [snapshot.semesterArchives, currentSemNormKey]);

  // Exclude any archive matching the active live semester so each semester shows at most once
  const pastArchiveEntries = useMemo(() => {
    const map = snapshot.semesterArchives ?? {};
    const byNorm = new Map<string, { key: string; rec: NonNullable<typeof currentSemArchive> }>();
    for (const [key, rec] of Object.entries(map)) {
      const norm = (normalizeSemesterLabel(rec.semester || key) || key)
        .trim()
        .toLowerCase();
      if (norm === currentSemNormKey) continue;
      if (!byNorm.has(norm)) {
        byNorm.set(norm, { key, rec });
      }
    }
    return Array.from(byNorm.values()).sort(
      (a, b) =>
        getSemesterNumber(a.rec.semester || a.key) -
        getSemesterNumber(b.rec.semester || b.key),
    );
  }, [snapshot.semesterArchives, currentSemNormKey]);

  const activeArchive = useMemo(() => {
    if (!selectedArchiveKey) return null;
    const match = pastArchiveEntries.find((e) => e.key === selectedArchiveKey);
    return match ? match.rec : null;
  }, [selectedArchiveKey, pastArchiveEntries]);

  const derivedArchive = useMemo(() => {
    if (!activeArchive) return null;
    const synth: PortalSnapshot = {
      ...snapshot,
      overallPortalPct: activeArchive.overallPortalPct,
      chartData: activeArchive.chartData,
      dateLogs: activeArchive.dateLogs,
      weeklyRoutine: activeArchive.weeklyRoutine,
      academic: {
        ...snapshot.academic,
        subjects: activeArchive.academicSubjects ?? snapshot.academic.subjects,
      },
      facultyBySubject: {
        ...(snapshot.facultyBySubject ?? {}),
        ...(activeArchive.facultyBySubject ?? {}),
      },
    };
    return deriveSubjectsAndTrend(synth);
  }, [activeArchive, snapshot]);

  const viewDateLogs = activeArchive ? activeArchive.dateLogs : snapshot.dateLogs;
  const viewSubjectsBase = derivedArchive ? derivedArchive.subjects : subjects;
  const viewTrend = derivedArchive ? derivedArchive.trend : trend;
  const viewOverallPresent = derivedArchive ? derivedArchive.overallPresent : overallPresent;
  const viewOverallTotal = derivedArchive ? derivedArchive.overallTotal : overallTotal;
  const viewPortalPct = activeArchive ? activeArchive.overallPortalPct : snapshot.overallPortalPct;
  const viewSemesterStart = activeArchive?.semesterStart || semesterStart;

  const activeLogDates = useMemo(
    () =>
      Object.keys(viewDateLogs)
        .filter((d) =>
          (viewDateLogs[d] ?? []).some(
            (l) => l.status === 'Present' || l.status === 'Absent',
          ),
        )
        .sort()
        .reverse(),
    [viewDateLogs],
  );

  // Total days elapsed from semesterStart (or earliest log date if earlier) to today / last archived log
  const totalDaysElapsed = useMemo(() => {
    const earliestLog = activeLogDates[activeLogDates.length - 1];
    const latestLog = activeLogDates[0];
    const startIso =
      earliestLog && (!viewSemesterStart || earliestLog < viewSemesterStart)
        ? earliestLog
        : viewSemesterStart || earliestLog || todayIso;
    const endIso = activeArchive ? latestLog || todayIso : todayIso;

    const startMs = new Date(`${startIso}T12:00:00`).getTime();
    const endMs = new Date(`${endIso}T12:00:00`).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      return Math.max(1, activeLogDates.length);
    }
    return Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  }, [activeLogDates, viewSemesterStart, activeArchive, todayIso]);


  const [focusedCode, setFocusedCode] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<'live' | 'erp'>('live');
  const [simMap, setSimMap] = useState<Record<string, { p: number; a: number }>>({});

  const simTotals = useMemo(() => {
    if (activeArchive) {
      return { addP: 0, addA: 0, subjectCount: 0, active: false };
    }
    let addP = 0;
    let addA = 0;
    let subjectCount = 0;
    for (const v of Object.values(simMap)) {
      addP += v.p;
      addA += v.a;
      if (v.p > 0 || v.a > 0) subjectCount += 1;
    }
    return { addP, addA, subjectCount, active: addP > 0 || addA > 0 };
  }, [simMap, activeArchive]);

  const todayAdjustments = useMemo(() => {
    if (activeArchive) {
      return { p: 0, t: 0, bySub: new Map<string, { p: number; t: number }>() };
    }
    const todayLogs = viewDateLogs[todayIso] ?? [];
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
  }, [viewDateLogs, todayIso, activeArchive]);

  const effectiveSource = activeArchive ? 'live' : dataSource;

  const displaySubjects = useMemo(() => {
    if (effectiveSource === 'live') return viewSubjectsBase;
    return viewSubjectsBase.map((s) => {
      const adj = todayAdjustments.bySub.get(`${s.shortCode.trim().toUpperCase()}__${s.type}`);
      const present = adj ? Math.max(0, s.present - adj.p) : s.present;
      const total = adj ? Math.max(0, s.total - adj.t) : s.total;
      return { ...s, present, total };
    });
  }, [effectiveSource, viewSubjectsBase, todayAdjustments]);

  const fullHistorySynced = activeArchive
    ? viewOverallTotal > 0
    : (historyComplete ??
      (countMissingDates(viewDateLogs, viewSemesterStart, todayIso) === 0 && viewOverallTotal > 0));

  const sourcePresent =
    effectiveSource === 'erp'
      ? Math.max(0, viewOverallPresent - todayAdjustments.p)
      : viewOverallPresent;
  const sourceTotal =
    effectiveSource === 'erp'
      ? Math.max(0, viewOverallTotal - todayAdjustments.t)
      : viewOverallTotal;
  const sourceDaysElapsed =
    effectiveSource === 'erp' ? Math.max(0, totalDaysElapsed - 1) : totalDaysElapsed;
  const sourceDaysHeld =
    effectiveSource === 'erp'
      ? activeLogDates.filter((d) => d < todayIso).length
      : activeLogDates.length;

  const baseOverallPresent = sourcePresent;
  const baseOverallTotal = sourceTotal;

  const baseOverallPct =
    effectiveSource === 'erp'
      ? viewPortalPct
      : fullHistorySynced && baseOverallTotal > 0
        ? (baseOverallPresent / baseOverallTotal) * 100
        : viewPortalPct;

  const simFallbackTotal = baseOverallTotal > 0 ? baseOverallTotal : 450;
  const simFallbackPresent =
    baseOverallTotal > 0
      ? baseOverallPresent
      : Math.round((viewPortalPct / 100) * simFallbackTotal);

  const effectivePresent = baseOverallPresent + simTotals.addP;
  const effectiveTotal = baseOverallTotal + simTotals.addP + simTotals.addA;
  const effectiveOverallPct =
    effectiveSource === 'erp' && !simTotals.active
      ? viewPortalPct
      : simTotals.active
        ? ((simFallbackPresent + simTotals.addP) /
            (simFallbackTotal + simTotals.addP + simTotals.addA)) *
          100
        : fullHistorySynced
          ? effectiveTotal > 0
            ? (effectivePresent / effectiveTotal) * 100
            : viewPortalPct
          : viewPortalPct;

  const simDeltaPct = simTotals.active ? effectiveOverallPct - baseOverallPct : 0;

  const overallStats =
    effectiveSource === 'erp' && !simTotals.active
      ? {
          ...computeAttendanceStats(effectivePresent, effectiveTotal, goalPct),
          pct: viewPortalPct,
          status: (viewPortalPct >= goalPct + 5
            ? 'safe'
            : viewPortalPct >= goalPct
              ? 'warning'
              : 'critical') as 'safe' | 'warning' | 'critical',
        }
      : fullHistorySynced || simTotals.active
        ? computeAttendanceStats(effectivePresent, effectiveTotal, goalPct)
        : {
            pct: viewPortalPct,
            missed: 0,
            safeToSkip: 0,
            mustAttend: 0,
            status: (viewPortalPct >= goalPct + 5
              ? 'safe'
              : viewPortalPct >= goalPct
                ? 'warning'
                : 'critical') as 'safe' | 'warning' | 'critical',
          };

  const sourceTrend = useMemo(
    () =>
      effectiveSource === 'erp'
        ? viewTrend.filter((pt) => pt.dateIso < todayIso)
        : viewTrend,
    [effectiveSource, viewTrend, todayIso],
  );

  const barData = useMemo(
    () =>
      displaySubjects.map((s) => {
        const useLiveCalc = effectiveSource === 'live' && fullHistorySynced && s.total > 0;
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
    [displaySubjects, goalPct, fullHistorySynced, effectiveSource],
  );

  const canSaveCurrentSem = Boolean(
    !activeArchive &&
      onArchiveSemester &&
      snapshot.mode !== 'demo' &&
      (snapshot.overallPortalPct > 0 || overallTotal > 0 || activeLogDates.length > 0),
  );

  const endSemFinished = useMemo(
    () => hasEndSemExamsFinished(snapshot.exams, semesterStart),
    [snapshot.exams, semesterStart],
  );

  // Show minimal 1-line save prompt only after end-sem exams finish and until the semester is saved
  const showSaveBanner = Boolean(
    canSaveCurrentSem && endSemFinished && !currentSemArchive,
  );

  return (
    <div className="space-y-6">
      {/* Minimal 1-Line Semester Save Prompt (no dismiss button, permanently hidden once saved) */}
      {showSaveBanner && (
        <div className="spine-card !rounded-[20px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 border-[var(--brand-spine)]/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="h-7 w-7 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--brand-soft)',
                color: 'var(--brand-spine)',
              }}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-xs font-semibold text-[var(--text-ink)] truncate">
              Save {currentSemLabel} attendance
            </span>
          </div>

          <button
            type="button"
            onClick={() => onArchiveSemester?.(currentSemLabel)}
            className="rounded-full px-3.5 py-1.5 text-[11.5px] font-bold bg-[var(--brand-spine)] text-[#101218] hover:opacity-90 transition-opacity shrink-0"
          >
            Save
          </button>
        </div>
      )}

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

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-end sm:items-center sm:justify-end xl:justify-start gap-2">
              {activeArchive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--text-secondary)] tnum">
                  Saved {formatDateDdMmYyyy(activeArchive.archivedAt.slice(0, 10))} · Read-only
                </span>
              ) : (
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
              )}

              <div className="flex items-center gap-2">
                {pastArchiveEntries.length > 0 && (
                  <div className="relative inline-flex items-center">
                    <select
                      value={selectedArchiveKey ?? '__live__'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedArchiveKey(val === '__live__' ? null : val);
                        setFocusedCode(null);
                        setSimMap({});
                      }}
                      aria-label="Select attendance semester"
                      className="rounded-full h-8 appearance-none bg-[var(--bg-inset)] border border-[var(--border-rule)] pl-3 pr-7 text-[11.5px] font-bold text-[var(--text-ink)] tnum cursor-pointer transition-colors hover:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[#F08A38]/40 focus:border-[#F08A38]"
                    >
                      <option value="__live__">{currentSemLabel}</option>
                      {pastArchiveEntries.map(({ key, rec }) => (
                        <option key={key} value={key}>
                          {rec.semester}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--text-mute)]" />
                  </div>
                )}

                <span className="h-8 inline-flex items-center rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-3 text-[11.5px] font-semibold text-[var(--text-secondary)] tnum">
                  Goal {goalPct}%
                </span>
              </div>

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
          <TrendAreaChart points={sourceTrend} goalPct={goalPct} isDark={isDark} animateKey={animateKey} />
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
                preferPortalPct={effectiveSource === 'erp'}
                facultyBySubject={
                  activeArchive?.facultyBySubject ?? snapshot.facultyBySubject
                }
                overallPresent={sourcePresent}
                overallTotal={sourceTotal}
                overallPortalPct={viewPortalPct}
                animateKey={animateKey}
                simDelta={activeArchive ? undefined : simMap[sub.shortCode]}
                onSimDelta={
                  activeArchive
                    ? undefined
                    : (code, p, a) =>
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
