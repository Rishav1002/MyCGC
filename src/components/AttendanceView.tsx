'use client';

import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  computeAttendanceStats,
  computeElapsedAttendanceDays,
  countMissingDates,
  normalizeLectureKind,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import type { TrendPoint } from '@/lib/attendance-math';
import { formatPct } from '@/lib/format';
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
}

/**
 * Attendance View:
 * - Standing Overview (Attended, Missed, Held, Days X/Y)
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
}: AttendanceViewProps) {
  const todayIso = useMemo(() => toLocalIsoDate(), []);
  const yesterdayIso = useMemo(() => {
    const d = new Date(`${todayIso}T12:00:00`);
    if (Number.isNaN(d.getTime())) return todayIso;
    d.setDate(d.getDate() - 1);
    return toLocalIsoDate(d);
  }, [todayIso]);

  // Filter active lecture days strictly to current semester so prior-semester keys never skew start date
  const activeLogDatesAsc = useMemo(
    () =>
      Object.keys(snapshot.dateLogs)
        .filter(
          (d) =>
            (!semesterStart || d >= semesterStart) &&
            (snapshot.dateLogs[d] ?? []).some(
              (l) => l.status === 'Present' || l.status === 'Absent',
            ),
        )
        .sort(),
    [snapshot.dateLogs, semesterStart],
  );

  const erpLogDatesAsc = useMemo(
    () => activeLogDatesAsc.filter((d) => d < todayIso),
    [activeLogDatesAsc, todayIso],
  );

  const totalDaysElapsed = useMemo(
    () => computeElapsedAttendanceDays(activeLogDatesAsc, todayIso),
    [activeLogDatesAsc, todayIso],
  );

  const erpDaysElapsed = useMemo(
    () => computeElapsedAttendanceDays(erpLogDatesAsc, yesterdayIso),
    [erpLogDatesAsc, yesterdayIso],
  );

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
  const sourceDaysElapsed = dataSource === 'erp' ? erpDaysElapsed : totalDaysElapsed;
  const sourceDaysHeld =
    dataSource === 'erp' ? erpLogDatesAsc.length : activeLogDatesAsc.length;

  const baseOverallPresent = sourcePresent;
  const baseOverallTotal = sourceTotal;

  const simActive = dataSource === 'live' && simTotals.active;
  const hasOverallBaseline = baseOverallTotal > 0 || snapshot.overallPortalPct > 0;

  const baseOverallPct =
    dataSource === 'erp'
      ? snapshot.overallPortalPct
      : fullHistorySynced && baseOverallTotal > 0
        ? (baseOverallPresent / baseOverallTotal) * 100
        : snapshot.overallPortalPct;

  const simFallbackTotal =
    baseOverallTotal > 0
      ? baseOverallTotal
      : snapshot.overallPortalPct > 0
        ? 450
        : 0;
  const simFallbackPresent =
    baseOverallTotal > 0
      ? baseOverallPresent
      : snapshot.overallPortalPct > 0
        ? Math.round((snapshot.overallPortalPct / 100) * 450)
        : 0;

  const effectivePresent = simActive ? baseOverallPresent + simTotals.addP : baseOverallPresent;
  const effectiveTotal = simActive
    ? baseOverallTotal + simTotals.addP + simTotals.addA
    : baseOverallTotal;
  const effectiveOverallPct =
    dataSource === 'erp'
      ? snapshot.overallPortalPct
      : simActive && simFallbackTotal > 0
        ? ((simFallbackPresent + simTotals.addP) /
            (simFallbackTotal + simTotals.addP + simTotals.addA)) *
          100
        : fullHistorySynced
          ? effectiveTotal > 0
            ? (effectivePresent / effectiveTotal) * 100
            : snapshot.overallPortalPct
          : snapshot.overallPortalPct;

  const simDeltaPct = simActive && hasOverallBaseline ? effectiveOverallPct - baseOverallPct : 0;

  const overallStats =
    dataSource === 'erp'
      ? {
          ...computeAttendanceStats(baseOverallPresent, baseOverallTotal, goalPct),
          pct: snapshot.overallPortalPct,
          status: (snapshot.overallPortalPct >= goalPct + 5
            ? 'safe'
            : snapshot.overallPortalPct >= goalPct
              ? 'warning'
              : 'critical') as 'safe' | 'warning' | 'critical',
        }
      : fullHistorySynced || simActive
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

  const sourceTrend = useMemo(
    () =>
      dataSource === 'erp'
        ? trend.filter((pt) => pt.dateIso < todayIso)
        : trend,
    [dataSource, trend, todayIso],
  );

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

  return (
    <div className="space-y-6">
      {/* Sticky Top What-If Morph Strip (Live mode only) */}
      {simActive && hasOverallBaseline && (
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
                fullHistorySynced || simActive ? (
                  <>
                    Safe to miss{' '}
                    <CountUp
                      value={overallStats.safeToSkip}
                      replayKey={animateKey}
                      className="text-[var(--brand-spine)] font-extrabold"
                    />{' '}
                    {overallStats.safeToSkip === 1 ? 'lecture' : 'lectures'}
                  </>
                ) : (
                  `Above ${goalPct}% goal`
                )
              ) : fullHistorySynced || simActive ? (
                goalPct >= 100 ? (
                  <>
                    <CountUp
                      value={Math.max(0, effectiveTotal - effectivePresent)}
                      replayKey={animateKey}
                      className="text-[var(--brand-spine)] font-extrabold"
                    />{' '}
                    missed
                  </>
                ) : (
                  <>
                    Attend next{' '}
                    <CountUp
                      value={overallStats.mustAttend}
                      replayKey={animateKey}
                      className="text-[var(--brand-spine)] font-extrabold"
                    />{' '}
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
                  aria-pressed={dataSource === 'live'}
                  onClick={() => setDataSource('live')}
                  className={`spine-seg-btn ${dataSource === 'live' ? 'active' : ''}`}
                >
                  Live
                </button>
                <button
                  type="button"
                  data-active={dataSource === 'erp'}
                  aria-pressed={dataSource === 'erp'}
                  onClick={() => setDataSource('erp')}
                  className={`spine-seg-btn ${dataSource === 'erp' ? 'active' : ''}`}
                >
                  ERP
                </button>
              </div>

              <span className="h-8 inline-flex items-center rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-3 text-[11.5px] font-semibold text-[var(--text-secondary)] tnum">
                Goal {goalPct}%
              </span>

              {simActive && (
                <span className="rounded-full px-3 py-1 text-xs font-semibold tnum bg-[var(--brand-soft)] text-[var(--brand-text)]">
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
              {fullHistorySynced || simActive ? (
                <CountUp value={effectivePresent} replayKey={animateKey} />
              ) : (
                '—'
              )}
            </div>
          </div>
          <div className="spine-inset p-3.5 text-center border border-[var(--border-rule)]">
            <div className="text-[11px] font-medium text-[var(--text-mute)]">Missed</div>
            <div className="mt-1 text-xl font-bold font-display tnum" style={{ color: 'var(--status-risk)' }}>
              {fullHistorySynced || simActive ? (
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
              {fullHistorySynced || simActive ? (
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
                preferPortalPct={dataSource === 'erp'}
                hideWhatIf={dataSource === 'erp'}
                facultyBySubject={snapshot.facultyBySubject}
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
