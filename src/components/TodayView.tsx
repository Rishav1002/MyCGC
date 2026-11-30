'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  MapPin,
  Megaphone,
  PieChart,
  X,
} from 'lucide-react';
import {
  buildFacultyDirectory,
  computeExamStats,
  getNextRoutineSlot,
  resolveFacultyName,
  sanitizeFacultyName,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import { formatDateDdMmYyyy, formatFeeType, formatPct } from '@/lib/format';
import { CountUp } from '@/components/CountUp';
import type { NavPage, PortalSnapshot, SubjectAttendance, UserSettings } from '@/types/portal';

interface TodayViewProps {
  snapshot: PortalSnapshot;
  subjects: SubjectAttendance[];
  overallPresent: number;
  overallTotal: number;
  logDaysCount: number;
  historyComplete?: boolean;
  settings: UserSettings;
  animateKey?: number | string;
  onNavigate: (tab: NavPage) => void;
  onDismissFeeAlert: () => void;
}

/**
 * Today Tab:
 * - Dark Attendance overview card placed cleanly above Today schedule
 * - Expandable live lecture card in glossy Blue glass (#2D46C9)
 * - Up-Coming Exams countdown and campus Events
 */
export function TodayView({
  snapshot,
  subjects,
  overallPresent,
  overallTotal,
  logDaysCount,
  historyComplete = false,
  settings,
  animateKey,
  onNavigate,
  onDismissFeeAlert,
}: TodayViewProps) {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      );
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayDayIdx = new Date().getDay();
  const todayRoutine = snapshot.weeklyRoutine
    .filter((slot) => slot.dayIndex === todayDayIdx)
    .sort((a, b) => a.startMins - b.startMins);

  const { live, next } = getNextRoutineSlot(todayRoutine);

  const pendingFees = snapshot.fees.filter((f) => f.status === 'pending');
  const pendingAmount = pendingFees.reduce((sum, f) => sum + f.amount, 0);

  const belowGoalSubjects = subjects
    .filter((s) => s.portalPct < settings.attendanceGoal)
    .sort((a, b) => a.portalPct - b.portalPct);

  const erpPct = snapshot.overallPortalPct;
  const hasCounts = historyComplete && logDaysCount > 0 && overallTotal > 0;
  const erpMissed = hasCounts ? Math.max(0, overallTotal - overallPresent) : 0;
  const todayIso = toLocalIsoDate();
  const examStats = computeExamStats(snapshot.exams);
  const upcomingExams = examStats.sorted.filter((ex) => !ex.isoDate || ex.isoDate >= todayIso);

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const statusColor =
    erpPct >= settings.attendanceGoal + 5
      ? 'var(--status-safe)'
      : erpPct >= settings.attendanceGoal
        ? 'var(--status-warn)'
        : 'var(--status-risk)';

  const todayHeaderStr = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

  const todayMarkBySubject = new Map(
    snapshot.todayLectures.map((l) => [l.subjectShort.toUpperCase(), l.status]),
  );
  const facultyDir = buildFacultyDirectory(snapshot);

  return (
    <div className="space-y-5">
      {/* Hideable Alert Banner */}
      {settings.showFeeAlert && (pendingAmount > 0 || belowGoalSubjects.length > 0) && (
        <div className="spine-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: 'var(--status-warn)' }} />
            <div className="text-xs text-[var(--text-secondary)] min-w-0">
              {pendingAmount > 0 ? (
                <span>
                  <strong className="text-[var(--text-ink)] tnum">
                    ₹{pendingAmount.toLocaleString('en-IN')} due
                  </strong>{' '}
                  ({pendingFees.map((f) => formatFeeType(f.feeType)).join(', ')})
                </span>
              ) : (
                <span>
                  <strong className="text-[var(--text-ink)]">
                    {belowGoalSubjects.length} below {settings.attendanceGoal}%:
                  </strong>{' '}
                  {belowGoalSubjects
                    .slice(0, 3)
                    .map((s) => `${s.shortCode} ${formatPct(s.portalPct)}%`)
                    .join(', ')}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(pendingAmount > 0 ? 'fees' : 'attendance')}
              className="spine-control px-3 py-1.5 text-xs font-semibold text-[var(--text-ink)]"
            >
              {pendingAmount > 0 ? 'Fees' : 'Attend'}
            </button>
            <button
              type="button"
              onClick={onDismissFeeAlert}
              aria-label="Dismiss alert"
              className="spine-control h-8 w-8 flex items-center justify-center text-[var(--text-mute)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Responsive Grid: Attendance above Today on primary column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-4">
          {/* Dark Attendance Overview Card (Placed above Today) */}
          <section className="glass-dark-card p-5 sm:p-6 text-white space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#9CA3B4] inline-flex items-center gap-1.5">
                <PieChart className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
                Attendance
              </span>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-semibold text-[var(--brand-spine)] hover:underline"
              >
                Details
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div
                className="text-4xl font-extrabold font-display tnum shrink-0"
                style={{ color: statusColor }}
              >
                <CountUp
                  value={erpPct}
                  decimals={2}
                  replayKey={animateKey}
                  suffix="%"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 sm:min-w-[300px]">
                <div className="rounded-[18px] bg-white/[0.06] border border-white/[0.08] p-3">
                  <div className="text-[11px] text-[#9CA3B4]">Attended</div>
                  <div
                    className="mt-0.5 text-lg font-bold font-display tnum"
                    style={{ color: 'var(--status-safe)' }}
                  >
                    {hasCounts ? (
                      <CountUp value={overallPresent} replayKey={animateKey} />
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
                <div className="rounded-[18px] bg-white/[0.06] border border-white/[0.08] p-3">
                  <div className="text-[11px] text-[#9CA3B4]">Missed</div>
                  <div
                    className="mt-0.5 text-lg font-bold font-display tnum"
                    style={{ color: 'var(--status-risk)' }}
                  >
                    {hasCounts ? (
                      <CountUp value={erpMissed} replayKey={animateKey} />
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
                <div className="rounded-[18px] bg-white/[0.06] border border-white/[0.08] p-3">
                  <div className="text-[11px] text-[#9CA3B4]">Held</div>
                  <div className="mt-0.5 text-lg font-bold font-display tnum text-white">
                    {hasCounts ? (
                      <CountUp value={overallTotal} replayKey={animateKey} />
                    ) : (
                      '—'
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Today's Lectures Schedule */}
          <section className="spine-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-rule)] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[var(--text-ink)]">Today</h2>
              <p className="text-xs text-[var(--text-mute)] mt-0.5 tnum">
                {todayHeaderStr} · {todayRoutine.length}{' '}
                {todayRoutine.length === 1 ? 'lecture' : 'lectures'}
              </p>
            </div>
            <div className="tnum font-display text-lg font-extrabold text-[var(--brand-spine)]">
              {clockText}
            </div>
          </div>

          {todayRoutine.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-7 w-7" style={{ color: 'var(--status-safe)' }} />
              <div className="text-sm font-bold text-[var(--text-ink)]">
                No lectures today
              </div>
            </div>
          ) : (
            <div className="p-3 sm:p-4 space-y-2">
              {todayRoutine.map((slot, idx) => {
                const isRunning = live === slot;
                const isNext = next === slot;
                const isPast = slot.endMins <= nowMins;
                const markedStatus = todayMarkBySubject.get(slot.subjectShort.toUpperCase());

                const minsRemaining = isRunning ? Math.max(1, slot.endMins - nowMins) : 0;
                const progressPct = isRunning
                  ? Math.max(
                      4,
                      Math.min(
                        100,
                        ((nowMins - slot.startMins) / Math.max(1, slot.endMins - slot.startMins)) *
                          100,
                      ),
                    )
                  : 0;

                const prevSlot = idx > 0 ? todayRoutine[idx - 1] : null;
                const gapMins = prevSlot ? slot.startMins - prevSlot.endMins : 0;
                const hasBreakBefore = Boolean(prevSlot && gapMins >= 15);
                const isBreakActive = Boolean(
                  hasBreakBefore &&
                    !live &&
                    prevSlot &&
                    nowMins >= prevSlot.endMins &&
                    nowMins < slot.startMins,
                );
                const breakRemaining = isBreakActive ? Math.max(1, slot.startMins - nowMins) : 0;
                const breakProgressPct =
                  isBreakActive && prevSlot
                    ? Math.max(
                        4,
                        Math.min(
                          100,
                          ((nowMins - prevSlot.endMins) / Math.max(1, gapMins)) * 100,
                        ),
                      )
                    : 0;

                const timeParts = slot.timeRange.split(/\s*(?:to|-|–)\s*/i);
                const startText = timeParts[0] || slot.timeRange;
                const endText = timeParts[1] ? `to ${timeParts[1]}` : '';

                return (
                  <div key={`${slot.index}-${slot.subjectShort}-${slot.timeRange}`}>
                    {hasBreakBefore && (
                      <div className="mb-2">
                        {/* Contracted Break Pill when not currently in break */}
                        <div
                          className="grid"
                          style={{
                            gridTemplateRows: isBreakActive ? '0fr' : '1fr',
                            transition: 'grid-template-rows 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        >
                          <div className="overflow-hidden">
                            <div
                              className="px-4 py-1.5 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-mute)] inline-block transition-opacity duration-200"
                              style={{ opacity: isBreakActive ? 0 : 1 }}
                            >
                              Break until {startText}
                            </div>
                          </div>
                        </div>

                        {/* Expanded "Happening now" Break Card */}
                        <div
                          className="grid"
                          style={{
                            gridTemplateRows: isBreakActive ? '1fr' : '0fr',
                            transition: 'grid-template-rows 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        >
                          <div className="overflow-hidden rounded-[22px]">
                            <div
                              className="relative p-5 sm:p-6 space-y-4 overflow-hidden rounded-[22px] isolation-isolate [transform:translateZ(0)] border border-[var(--brand-spine)]/35 transition-opacity duration-300"
                              style={{
                                background:
                                  'linear-gradient(145deg, #1E2434 0%, #151A27 100%)',
                                color: '#FFFFFF',
                                opacity: isBreakActive ? 1 : 0,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex items-center gap-2">
                                  <span className="text-xs font-semibold tracking-wide text-white/85">
                                    Happening now
                                  </span>
                                  <span className="rounded-full bg-[var(--brand-spine)]/20 border border-[var(--brand-spine)]/40 px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-spine)]">
                                    Break
                                  </span>
                                </div>
                                <span className="rounded-full px-3 py-1 text-xs font-bold tnum bg-white/15 text-white">
                                  {breakRemaining} min left
                                </span>
                              </div>

                              <div className="space-y-1.5 relative z-10">
                                <h3 className="font-display text-lg sm:text-xl font-extrabold leading-snug tracking-tight">
                                  Break
                                </h3>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-white/80 tnum">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
                                    Up next: {slot.subjectShort} at {startText}
                                  </span>
                                  {slot.room && (
                                    <span className="inline-flex items-center gap-1.5">
                                      <MapPin className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
                                      {slot.room}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="relative z-10 h-1.5 w-full rounded-full overflow-hidden bg-white/15">
                                <div
                                  className="bar-fill h-full rounded-full bg-[var(--brand-spine)]"
                                  style={{ transform: `scaleX(${breakProgressPct / 100})` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Expanded Live Lecture Card (#2D46C9 with smooth clipped corners) */}
                    <div
                      className="grid"
                      style={{
                        gridTemplateRows: isRunning ? '1fr' : '0fr',
                        transition: 'grid-template-rows 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    >
                      <div className="overflow-hidden rounded-[22px]">
                        <div
                          className="relative p-5 sm:p-6 space-y-4 overflow-hidden rounded-[22px] isolation-isolate [transform:translateZ(0)] border border-white/20 transition-opacity duration-300"
                          style={{
                            background: 'linear-gradient(145deg, #2D46C9 0%, #2439AC 100%)',
                            color: '#FFFFFF',
                            opacity: isRunning ? 1 : 0,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold tracking-wide opacity-90">
                              Happening now
                            </span>
                            <span className="rounded-full px-3 py-1 text-xs font-bold tnum bg-white/20 text-white">
                              {minsRemaining} min left
                            </span>
                          </div>

                          <div className="space-y-2 relative z-10">
                            <h3 className="font-display text-lg sm:text-xl font-extrabold leading-snug tracking-tight">
                              {slot.subjectName}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium opacity-95 tnum">
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5" />
                                {slot.timeRange}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5" />
                                {slot.room || '—'}
                              </span>
                              {(() => {
                                const liveFac = sanitizeFacultyName(
                                  resolveFacultyName(
                                    slot.subjectShort,
                                    slot.faculty,
                                    facultyDir,
                                    undefined,
                                    slot.subjectName,
                                  ),
                                );
                                return liveFac && liveFac !== 'Faculty' ? (
                                  <span>{liveFac}</span>
                                ) : null;
                              })()}
                            </div>
                          </div>

                          <div className="relative z-10 h-1.5 w-full rounded-full overflow-hidden bg-white/25">
                            <div
                              className="bar-fill h-full rounded-full bg-white"
                              style={{ transform: `scaleX(${progressPct / 100})` }}
                            />
                          </div>

                          <span
                            aria-hidden="true"
                            className="pointer-events-none select-none absolute bottom-3 right-4 font-display text-2xl font-bold tracking-tight leading-none text-white/15"
                          >
                            {slot.subjectShort}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Contracted Frosted Inset Row */}
                    <div
                      className="grid"
                      style={{
                        gridTemplateRows: isRunning ? '0fr' : '1fr',
                        transition: 'grid-template-rows 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    >
                      <div className="overflow-hidden">
                        <div
                          className="spine-inset border border-[var(--border-subtle)] px-4 py-3 grid grid-cols-12 gap-2 sm:gap-3 items-center hover:bg-[var(--bg-inset-hover)] transition-all duration-300"
                          style={{ opacity: isRunning ? 0 : 1 }}
                        >
                          <div className="col-span-4 sm:col-span-3 tnum leading-tight">
                            <div className="text-xs sm:text-sm font-bold text-[var(--text-ink)]">
                              {startText}
                            </div>
                            {endText && (
                              <div className="text-[11px] text-[var(--text-mute)]">{endText}</div>
                            )}
                          </div>

                          <div className="col-span-4 sm:col-span-4 min-w-0">
                            <div className="text-sm font-bold text-[var(--text-ink)] truncate">
                              {slot.subjectShort}
                            </div>
                          </div>

                          <div className="hidden sm:block sm:col-span-2 text-xs text-[var(--text-secondary)] truncate">
                            {slot.room || '—'}
                          </div>

                          <div className="col-span-4 sm:col-span-3 text-right">
                            {markedStatus ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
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
                                {markedStatus === 'Present' ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <X className="h-3 w-3" />
                                )}
                                {markedStatus}
                              </span>
                            ) : isNext ? (
                              <span
                                className="inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold"
                                style={{
                                  color: 'var(--brand-spine)',
                                  backgroundColor: 'var(--brand-soft)',
                                }}
                              >
                                Up next
                              </span>
                            ) : isPast ? (
                              <span className="inline-block rounded-full px-2.5 py-1 text-[11px] font-medium bg-[var(--bg-paper)] text-[var(--text-mute)]">
                                Done
                              </span>
                            ) : (
                              <span className="inline-block rounded-full px-2.5 py-1 text-[11px] font-medium bg-[var(--bg-paper)] text-[var(--text-secondary)]">
                                Upcoming
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="px-5 py-3 border-t border-[var(--border-rule)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-mute)] tnum">
              {snapshot.todayLectures.length > 0
                ? `${snapshot.todayLectures.filter((l) => l.status === 'Present').length}/${snapshot.todayLectures.length} attended today`
                : `${todayRoutine.length} ${todayRoutine.length === 1 ? 'lecture' : 'lectures'}`}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('routine')}
              className="font-semibold text-[var(--brand-spine)] hover:underline"
            >
              Schedule
            </button>
          </div>
        </section>
        </div>

        {/* Right Side: Up-Coming Exams + Events */}
        <div className="lg:col-span-4 space-y-4">

          {/* Up-Coming Exams Card (All upcoming subjects with short code & standout date) */}
          <section className="spine-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-ink)] inline-flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-[var(--brand-spine)]" />
                Up-Coming Exams
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('datesheet')}
                className="text-xs font-semibold text-[var(--brand-spine)] hover:underline"
              >
                View all
              </button>
            </div>

            {upcomingExams.length === 0 ? (
              <p className="text-xs text-[var(--text-mute)]">
                {snapshot.exams.length > 0 ? 'All exams completed.' : 'No upcoming exams.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1 glass-scrollbar">
                {upcomingExams.map((ex) => {
                  const dateMs = new Date(`${ex.isoDate}T00:00:00`).getTime();
                  const todayStart = new Date();
                  todayStart.setHours(0, 0, 0, 0);
                  const daysAway = Number.isNaN(dateMs)
                    ? null
                    : Math.max(0, Math.round((dateMs - todayStart.getTime()) / 86400000));

                  return (
                    <div
                      key={`${ex.subjectCode}-${ex.isoDate}`}
                      className="spine-inset border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-[var(--text-ink)]">
                            {ex.subjectShort}
                          </span>
                          {daysAway !== null && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold tnum"
                              style={{
                                color: 'var(--brand-spine)',
                                backgroundColor: 'var(--brand-soft)',
                              }}
                            >
                              {daysAway === 0 ? 'Today' : `${daysAway}d`}
                            </span>
                          )}
                        </div>
                        <div className="tnum text-[11px] text-[var(--text-mute)] truncate">
                          {ex.fromTime}–{ex.toTime}
                          {ex.location ? ` · ${ex.location}` : ''}
                        </div>
                      </div>

                      <div className="shrink-0 rounded-[14px] bg-[var(--brand-spine)] text-white px-3 py-1.5 text-center shadow-sm">
                        <div className="tnum text-xs font-extrabold leading-none">
                          {formatDateDdMmYyyy(ex.isoDate || ex.dateStr)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="spine-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-ink)] inline-flex items-center gap-1.5">
                <Megaphone className="h-4 w-4 text-[var(--text-mute)]" />
                Events
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="text-xs font-semibold text-[var(--brand-spine)] hover:underline"
              >
                View all
              </button>
            </div>

            {snapshot.events.length === 0 ? (
              <p className="text-xs text-[var(--text-mute)]">No upcoming events.</p>
            ) : (
              <div className="divide-y divide-[var(--border-rule)]">
                {snapshot.events.slice(0, 3).map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-ink)] truncate">
                        {ev.title}
                      </div>
                      <div className="tnum text-[var(--text-mute)]">
                        {formatDateDdMmYyyy(ev.fromDate)} · {ev.startTime}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {ev.category}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
