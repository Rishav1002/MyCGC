'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  GraduationCap,
  MapPin,
  Megaphone,
  PieChart,
  User,
  X,
} from 'lucide-react';
import {
  buildFacultyDirectory,
  computeExamStats,
  getExamTimingInfo,
  getNextRoutineSlot,
  normalizeLectureKind,
  resolveFacultyName,
  sanitizeFacultyName,
  toLocalIsoDate,
} from '@/lib/attendance-math';
import {
  detectSlashDateOrder,
  formatDateDdMmYyyy,
  formatPct,
  toTitleCase,
} from '@/lib/format';

function formatMins24h(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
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
 * - Upcoming Exams countdown and campus Events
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
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clockText = new Date(nowMs).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const now = new Date(nowMs);
  const todayDayIdx = now.getDay();
  const todayRoutine = snapshot.weeklyRoutine
    .filter((slot) => slot.dayIndex === todayDayIdx)
    .sort((a, b) => a.startMins - b.startMins);

  const { live, next } = getNextRoutineSlot(todayRoutine, now);

  const pendingFees = snapshot.fees.filter((f) => f.status === 'pending');
  const pendingAmount = pendingFees.reduce((sum, f) => sum + f.amount, 0);

  const belowGoalSubjects = subjects
    .filter((s) => s.portalPct < settings.attendanceGoal)
    .sort((a, b) => a.portalPct - b.portalPct);

  const hasCounts = historyComplete && logDaysCount > 0 && overallTotal > 0;
  const erpPct = hasCounts
    ? (overallPresent / overallTotal) * 100
    : snapshot.overallPortalPct;
  const erpMissed = hasCounts ? Math.max(0, overallTotal - overallPresent) : 0;
  const todayIso = toLocalIsoDate(now);
  const examStats = computeExamStats(snapshot.exams);
  const todayExams = examStats.sorted
    .filter((ex) => ex.isoDate === todayIso)
    .map((ex) => ({ exam: ex, timing: getExamTimingInfo(ex, now) }))
    .sort((a, b) => a.timing.startMins - b.timing.startMins);
  const upcomingExams = examStats.sorted.filter((ex) => !ex.isoDate || ex.isoDate >= todayIso);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const statusColor =
    erpPct >= settings.attendanceGoal + 5
      ? 'var(--status-safe)'
      : erpPct >= settings.attendanceGoal
        ? 'var(--status-warn)'
        : 'var(--status-risk)';

  const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const todayHeaderStr = `${SHORT_WEEKDAYS[now.getDay()]}, ${now.getDate()} ${SHORT_MONTHS[now.getMonth()]}`;

  // Sequential per-slot matching so duplicate subjects (e.g., 2 back-to-back lab slots) never overwrite each other
  const todayMarkBySlotIdx = new Map<number, 'Present' | 'Absent'>();
  const usedLogIndices = new Set<number>();
  todayRoutine.forEach((slot, idx) => {
    const code = slot.subjectShort.trim().toUpperCase();
    const kind = normalizeLectureKind(slot.lectureType);
    let matchIdx = snapshot.todayLectures.findIndex(
      (l, li) =>
        !usedLogIndices.has(li) &&
        l.subjectShort.trim().toUpperCase() === code &&
        normalizeLectureKind(l.lectureType) === kind,
    );
    if (matchIdx === -1) {
      matchIdx = snapshot.todayLectures.findIndex(
        (l, li) => !usedLogIndices.has(li) && l.subjectShort.trim().toUpperCase() === code,
      );
    }
    if (matchIdx >= 0) {
      usedLogIndices.add(matchIdx);
      todayMarkBySlotIdx.set(idx, snapshot.todayLectures[matchIdx].status);
    }
  });
  const facultyDir = buildFacultyDirectory(snapshot);

  // Next Scheduled Day All Lectures Prep + Smart Empty State
  const todayHoliday = snapshot.holidays.find((h) => {
    const dStr = formatDateDdMmYyyy(todayIso);
    const hNorm = formatDateDdMmYyyy(h.date);
    return hNorm === dStr || h.date === dStr || h.date === todayIso;
  });

  const nextScheduledDay = (() => {
    for (let offset = 1; offset <= 7; offset++) {
      const checkIdx = (todayDayIdx + offset) % 7;
      const dayList = snapshot.weeklyRoutine
        .filter((s) => s.dayIndex === checkIdx)
        .sort((a, b) => a.startMins - b.startMins);
      if (dayList.length > 0) {
        const nextDate = new Date(now);
        nextDate.setDate(now.getDate() + offset);
        const dateLabel = nextDate.toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'short',
        });
        return {
          dayName: dayList[0].dayName,
          dateLabel,
          count: dayList.length,
          firstSlot: dayList[0],
          slots: dayList,
        };
      }
    }
    return null;
  })();


  const eventDateOrder = detectSlashDateOrder(
    snapshot.events.flatMap((ev) => [ev.fromDate, ev.toDate]),
  );

  return (
    <div className="space-y-5">
      {/* Hideable Alert Banner (Single-Line A1 Clean Minimal) */}
      {settings.showFeeAlert && (pendingAmount > 0 || belowGoalSubjects.length > 0) && (
        <div className="spine-card px-4 py-2.5 flex flex-nowrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--status-warn)' }}
              aria-hidden="true"
            />
            {pendingAmount > 0 ? (
              <span className="text-xs sm:text-[13px] truncate whitespace-nowrap">
                <strong className="font-bold text-[var(--text-ink)] tnum">
                  ₹{pendingAmount.toLocaleString('en-IN')}
                </strong>{' '}
                <span className="font-medium text-[var(--text-mute)]">due</span>
              </span>
            ) : (
              <span className="text-xs sm:text-[13px] text-[var(--text-secondary)] truncate whitespace-nowrap">
                <strong className="font-bold text-[var(--text-ink)]">
                  {belowGoalSubjects.length} below {settings.attendanceGoal}%:
                </strong>{' '}
                {belowGoalSubjects
                  .slice(0, 3)
                  .map((s) => `${s.shortCode} ${formatPct(s.portalPct)}%`)
                  .join(', ')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(pendingAmount > 0 ? 'fees' : 'attendance')}
              className="spine-control h-8 px-3.5 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center justify-center cursor-pointer"
            >
              {pendingAmount > 0 ? 'Fees' : 'Attend'}
            </button>
            <button
              type="button"
              onClick={onDismissFeeAlert}
              aria-label="Dismiss alert"
              className="relative spine-control h-8 w-8 flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] cursor-pointer before:content-[''] before:absolute before:-inset-1.5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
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

          {/* Today's Lectures Schedule — Framed Option 2 Timeline */}
          <section className="spine-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-rule)]">
              <h2 className="text-lg sm:text-xl font-extrabold text-[var(--text-ink)] leading-none">
                Today
              </h2>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-xs font-semibold text-[var(--text-mute)] tnum whitespace-nowrap">
                  {todayHeaderStr}
                </span>
                <span className="h-3.5 w-px bg-[var(--border-rule)]" aria-hidden="true" />
                <span className="tnum font-display text-lg font-extrabold text-[#F08A38] leading-none">
                  {clockText}
                </span>
              </div>
            </div>

            {todayExams.length > 0 && (
              <div className="space-y-2.5">
                {todayExams.map(({ exam: ex, timing }, eIdx) => {
                  const isExamLive = timing.state === 'live';
                  const isExamDone = timing.state === 'completed';
                  const rawBlock = ex.blockNo
                    ?.replace(/^block\s*(?:no\.?)?\s*:?\s*/i, '')
                    .trim();
                  const hasCleanBlock = Boolean(
                    rawBlock &&
                      !/^[-—]+$/.test(rawBlock) &&
                      rawBlock.toUpperCase() !== 'TBA',
                  );
                  const venueLabel = hasCleanBlock
                    ? `${ex.location} · Block ${rawBlock}`
                    : ex.location || 'TBA';
                  const startLabel =
                    timing.startMins > 0 ? formatMins24h(timing.startMins) : ex.fromTime;
                  const endLabel =
                    timing.endMins > 0 ? formatMins24h(timing.endMins) : ex.toTime;

                  return (
                    <div
                      key={`today-exam-${ex.subjectCode}-${ex.isoDate}-${eIdx}`}
                      className="flex gap-3 items-stretch"
                    >
                      <div className="w-[46px] shrink-0 flex flex-col items-end pt-3 tnum">
                        <span
                          className={`text-xs font-bold leading-none ${
                            isExamLive
                              ? 'text-[#2D46C9] dark:text-[#6F8BFF]'
                              : 'text-[var(--text-ink)]'
                          }`}
                        >
                          {startLabel}
                        </span>
                        {endLabel && (
                          <span className="text-[10px] text-[var(--text-mute)] mt-1 leading-none">
                            {endLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        {isExamLive ? (
                          <div
                            className="relative rounded-[22px] p-4 overflow-hidden isolation-isolate [transform:translateZ(0)] border border-white/20"
                            style={{
                              background:
                                'linear-gradient(145deg, #2D46C9 0%, #2439AC 100%)',
                              color: '#FFFFFF',
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="font-watermark pointer-events-none select-none absolute right-3 bottom-4 text-[44px] sm:text-[48px] leading-none text-white/[0.17]"
                            >
                              {ex.subjectShort}
                            </span>

                            <div className="relative z-10 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-white/95">
                                  <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
                                  Exam happening now
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold bg-white/15 text-white border border-white/25">
                                    Live
                                  </span>
                                  <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold tnum bg-white/20 text-white">
                                    {timing.minsRemaining} min left
                                  </span>
                                </div>
                              </div>

                              <h3 className="font-display text-base sm:text-lg font-extrabold leading-snug tracking-tight pr-16 text-white">
                                {ex.subjectName}
                              </h3>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-white/90 pr-16">
                                <span className="inline-flex items-center gap-1.5 shrink-0">
                                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                                  <span>{venueLabel}</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5 shrink-0 tnum">
                                  <Clock className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    {ex.fromTime} to {ex.toTime}
                                  </span>
                                </span>
                              </div>

                              <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/25">
                                <div
                                  className="bar-fill h-full rounded-full bg-white"
                                  style={{
                                    transform: `scaleX(${Math.max(0.04, Math.min(1, timing.progressPct / 100))})`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="spine-inset border border-[var(--border-subtle)] !rounded-[20px] p-3.5 space-y-2 hover:bg-[var(--bg-inset-hover)] transition-all duration-200">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="shrink-0 rounded-full bg-[var(--bg-paper)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-ink)]">
                                  {ex.subjectShort}
                                </span>
                                <span className="shrink-0 rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--brand-spine)]">
                                  {ex.examType}
                                </span>
                              </div>
                              {isExamDone ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                                  style={{
                                    color: 'var(--status-safe)',
                                    backgroundColor: 'var(--status-safe-bg)',
                                  }}
                                >
                                  <Check className="h-3 w-3" />
                                  Completed
                                </span>
                              ) : (
                                <span
                                  className="inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold"
                                  style={{
                                    color: 'var(--brand-spine)',
                                    backgroundColor: 'var(--brand-soft)',
                                  }}
                                >
                                  Up next
                                </span>
                              )}
                            </div>

                            <h3 className="font-display text-[14.5px] sm:text-[15px] font-bold leading-snug break-words text-[var(--text-ink)]">
                              {ex.subjectName}
                            </h3>

                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-[11.5px] text-[var(--text-mute)]">
                              <span className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-[var(--text-secondary)]">
                                <MapPin className="h-3.5 w-3.5 text-[#F08A38] shrink-0" />
                                {venueLabel}
                              </span>
                              <span className="tnum inline-flex items-center gap-1.5 shrink-0">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                {ex.fromTime} to {ex.toTime}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {todayRoutine.length === 0 ? (
              todayExams.length === 0 ? (
              <div
                className={`py-6 px-3 text-center ${
                  nextScheduledDay || upcomingExams[0] ? 'space-y-3' : 'space-y-3.5'
                }`}
              >
                <CheckCircle2 className="mx-auto h-7 w-7" style={{ color: 'var(--status-safe)' }} />
                {nextScheduledDay || upcomingExams[0] ? (
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-[var(--text-ink)]">
                      {todayHoliday ? `Holiday · ${todayHoliday.title}` : 'All Clear for Today'}
                    </div>
                    <p className="text-xs text-[var(--text-mute)]">
                      {nextScheduledDay
                        ? `Next Lecture: ${nextScheduledDay.dateLabel} - ${nextScheduledDay.firstSlot.subjectShort} at ${
                            nextScheduledDay.firstSlot.startMins > 0
                              ? formatMins24h(nextScheduledDay.firstSlot.startMins)
                              : nextScheduledDay.firstSlot.timeRange
                          }`
                        : `Next Exam: ${upcomingExams[0].subjectShort} on ${formatDateDdMmYyyy(upcomingExams[0].isoDate || upcomingExams[0].dateStr)}`}
                    </p>
                  </div>
                ) : (
                  <div className="text-sm font-bold text-[var(--text-ink)]">
                    {todayHoliday ? `Holiday · ${todayHoliday.title}` : 'All Clear for Today'}
                  </div>
                )}
                <div
                  className={`flex flex-wrap items-center justify-center gap-2 ${
                    nextScheduledDay || upcomingExams[0] ? 'pt-1' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onNavigate('marks')}
                    className="spine-control !rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-1.5"
                  >
                    <Award className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
                    <span>Results</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('academic')}
                    className="spine-control !rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-1.5"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-[#6F8BFF]" />
                    <span>Academic</span>
                  </button>
                </div>
              </div>
              ) : null
            ) : (
              <div className="space-y-2.5">
                {todayRoutine.map((slot, idx) => {
                  const isRunning = live === slot;
                  const isNext = next === slot;
                  const isPast = slot.endMins <= nowMins;
                  const isLast = idx === todayRoutine.length - 1;
                  const markedStatus = todayMarkBySlotIdx.get(idx);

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
                  const startLabel =
                    slot.startMins > 0
                      ? formatMins24h(slot.startMins)
                      : (timeParts[0] || slot.timeRange).trim();
                  const endLabel =
                    slot.endMins > 0
                      ? formatMins24h(slot.endMins)
                      : (timeParts[1] || '').trim();
                  const prevEndLabel =
                    prevSlot && prevSlot.endMins > 0 ? formatMins24h(prevSlot.endMins) : '';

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
                  const cleanFaculty = resolvedFac && resolvedFac !== 'Faculty' ? resolvedFac : '';
                  const roomLabel = slot.room || '—';

                  return (
                    <div
                      key={`${slot.index}-${slot.subjectShort}-${slot.timeRange}`}
                      className="space-y-2.5"
                    >
                      {hasBreakBefore && (
                        <div>
                          {/* Contracted Break Pill */}
                          <div
                            className="grid"
                            style={{
                              gridTemplateRows: isBreakActive ? '0fr' : '1fr',
                              transition: 'grid-template-rows 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          >
                            <div className="overflow-hidden">
                              <div
                                className="pl-[58px] transition-opacity duration-200"
                                style={{ opacity: isBreakActive ? 0 : 1 }}
                              >
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-mute)] tnum">
                                  <Coffee className="h-3.5 w-3.5 text-[#F08A38] shrink-0" />
                                  Break until {startLabel}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Expanded Active Break Card Along Timeline Rail */}
                          <div
                            className="grid"
                            style={{
                              gridTemplateRows: isBreakActive ? '1fr' : '0fr',
                              transition: 'grid-template-rows 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          >
                            <div className="overflow-hidden">
                              <div
                                className="flex gap-3 items-stretch transition-opacity duration-200"
                                style={{ opacity: isBreakActive ? 1 : 0 }}
                              >
                                <div className="w-[46px] shrink-0 flex flex-col items-end pt-3 tnum">
                                  <span className="text-xs font-bold leading-none text-[#F08A38]">
                                    {prevEndLabel || startLabel}
                                  </span>
                                  <span className="text-[10px] text-[var(--text-mute)] mt-1 leading-none">
                                    {startLabel}
                                  </span>
                                  <div
                                    aria-hidden="true"
                                    className="w-[2px] flex-1 mt-2 mr-1 rounded-full bg-[#F08A38]"
                                  />
                                </div>

                                <div
                                  className="flex-1 min-w-0 relative rounded-[22px] p-4 overflow-hidden isolation-isolate [transform:translateZ(0)] border border-[#F08A38]/40 space-y-2.5"
                                  style={{
                                    background:
                                      'linear-gradient(145deg, rgba(36, 26, 20, 0.96) 0%, rgba(20, 18, 28, 0.96) 100%)',
                                    color: '#FFFFFF',
                                  }}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-white/90">
                                      <span className="h-2 w-2 rounded-full bg-[#F08A38] animate-pulse shrink-0" />
                                      Happening now
                                    </span>
                                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold tnum bg-[#F08A38]/25 text-[#F08A38] border border-[#F08A38]/40">
                                      {breakRemaining} min left
                                    </span>
                                  </div>

                                  <h3 className="font-display text-base sm:text-lg font-extrabold leading-snug text-white">
                                    Break
                                  </h3>

                                  <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/15">
                                    <div
                                      className="bar-fill h-full rounded-full bg-[#F08A38]"
                                      style={{ transform: `scaleX(${breakProgressPct / 100})` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Framed Timeline Row (Rail + Expandable Live Blue Card / Contracted Subcard) */}
                      <div className="flex gap-3 items-stretch">
                        <div className="w-[46px] shrink-0 flex flex-col items-end pt-3 tnum">
                          <span
                            className={`text-xs font-bold leading-none ${
                              isRunning
                                ? 'text-[#2D46C9] dark:text-[#6F8BFF]'
                                : 'text-[var(--text-ink)]'
                            }`}
                          >
                            {startLabel}
                          </span>
                          {endLabel && (
                            <span className="text-[10px] text-[var(--text-mute)] mt-1 leading-none">
                              {endLabel}
                            </span>
                          )}
                          {!isLast && (
                            <div
                              aria-hidden="true"
                              className={`w-[2px] flex-1 mt-2 mr-1 rounded-full ${
                                isRunning ? 'bg-[#2D46C9]' : 'bg-[var(--border-rule)]'
                              }`}
                            />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          {/* Enlarging Live Class Card (#2D46C9 + Syne Watermark) */}
                          <div
                            className="grid"
                            style={{
                              gridTemplateRows: isRunning ? '1fr' : '0fr',
                              transition:
                                'grid-template-rows 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          >
                            <div className="overflow-hidden rounded-[22px]">
                              <div
                                className="relative rounded-[22px] p-4 overflow-hidden isolation-isolate [transform:translateZ(0)] border border-white/20 transition-opacity duration-200"
                                style={{
                                  background:
                                    'linear-gradient(145deg, #2D46C9 0%, #2439AC 100%)',
                                  color: '#FFFFFF',
                                  opacity: isRunning ? 1 : 0,
                                }}
                              >
                                {/* Syne Faded Subject Watermark */}
                                <span
                                  aria-hidden="true"
                                  className="font-watermark pointer-events-none select-none absolute right-3 bottom-4 text-[44px] sm:text-[48px] leading-none text-white/[0.17]"
                                >
                                  {slot.subjectShort}
                                </span>

                                <div className="relative z-10 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-white/95">
                                      <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
                                      Happening now
                                    </span>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                          markedStatus === 'Present'
                                            ? 'bg-[#22C55E]/25 text-[#86EFAC] border border-[#4ADE80]/40'
                                            : markedStatus === 'Absent'
                                              ? 'bg-[#EF4444]/25 text-[#FCA5A5] border border-[#F87171]/40'
                                              : 'bg-white/15 text-white/85 border border-white/20'
                                        }`}
                                      >
                                        {markedStatus === 'Present' && <Check className="h-3 w-3" />}
                                        {markedStatus === 'Absent' && <X className="h-3 w-3" />}
                                        {markedStatus || 'Unmarked'}
                                      </span>
                                      <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold tnum bg-white/20 text-white">
                                        {minsRemaining} min left
                                      </span>
                                    </div>
                                  </div>

                                  <h3 className="font-display text-base sm:text-lg font-extrabold leading-snug tracking-tight pr-16 text-white">
                                    {subjectTitle}
                                  </h3>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-white/90 pr-16">
                                    <span className="inline-flex items-center gap-1.5 shrink-0">
                                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                                      <span>{roomLabel}</span>
                                    </span>
                                    {cleanFaculty && (
                                      <span className="inline-flex items-center gap-1.5 min-w-0">
                                        <User className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">{cleanFaculty}</span>
                                      </span>
                                    )}
                                  </div>

                                  <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/25">
                                    <div
                                      className="bar-fill h-full rounded-full bg-white"
                                      style={{ transform: `scaleX(${progressPct / 100})` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Contracted Lecture Subcard */}
                          <div
                            className="grid"
                            style={{
                              gridTemplateRows: isRunning ? '0fr' : '1fr',
                              transition:
                                'grid-template-rows 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          >
                            <div className="overflow-hidden">
                              <div
                                className="spine-inset border border-[var(--border-subtle)] !rounded-[20px] p-3.5 space-y-2 hover:bg-[var(--bg-inset-hover)] transition-all duration-200"
                                style={{ opacity: isRunning ? 0 : 1 }}
                              >
                                {/* Row 1: Short-code pill left + Status pill right */}
                                <div className="flex items-center justify-between gap-2">
                                  <span className="shrink-0 rounded-full bg-[var(--bg-paper)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-ink)]">
                                    {slot.subjectShort}
                                  </span>
                                  <div className="shrink-0">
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
                                        Unmarked
                                      </span>
                                    ) : (
                                      <span className="inline-block rounded-full px-2.5 py-1 text-[11px] font-medium bg-[var(--bg-paper)] text-[var(--text-secondary)]">
                                        Upcoming
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Row 2: Full subject name — no truncate */}
                                <h3 className="font-display text-[14.5px] sm:text-[15px] font-bold leading-snug break-words text-[var(--text-ink)]">
                                  {subjectTitle}
                                </h3>

                                {/* Row 3: Room left + Faculty right */}
                                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-[11.5px] text-[var(--text-mute)]">
                                  <span className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-[var(--text-secondary)]">
                                    <MapPin className="h-3.5 w-3.5 text-[#F08A38] shrink-0" />
                                    {roomLabel}
                                  </span>
                                  {cleanFaculty && (
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                      <User className="h-3.5 w-3.5 shrink-0" />
                                      <span className="truncate">{cleanFaculty}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(() => {
              const parts: string[] = [];
              if (snapshot.todayLectures.length > 0) {
                const attendedCount = snapshot.todayLectures.filter(
                  (l) => l.status === 'Present',
                ).length;
                parts.push(
                  `${attendedCount}/${snapshot.todayLectures.length} attended today`,
                );
              } else if (todayRoutine.length > 0) {
                parts.push(
                  `${todayRoutine.length} ${todayRoutine.length === 1 ? 'lecture' : 'lectures'}`,
                );
              }
              if (todayExams.length > 0) {
                parts.push(
                  `${todayExams.length} ${todayExams.length === 1 ? 'exam' : 'exams'}`,
                );
              }
              return (
                <div
                  className={`flex items-center pt-3 border-t border-[var(--border-rule)] text-xs ${
                    parts.length > 0 ? 'justify-between' : 'justify-end'
                  }`}
                >
                  {parts.length > 0 && (
                    <span className="text-[var(--text-mute)] tnum">
                      {parts.join(' · ')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('routine')}
                    className="inline-flex items-center gap-1 font-bold text-[#F08A38] hover:underline"
                  >
                    <span>Log</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })()}
          </section>


        </div>

        {/* Right Side: Upcoming Exams + Events */}
        <div className="lg:col-span-4 space-y-4">

          {/* Upcoming Exams Card (All upcoming subjects with short code & standout date) */}
          <section className="spine-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-ink)] inline-flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-[var(--brand-spine)]" />
                Upcoming Exams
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
              <div className="space-y-2 max-h-[280px] lg:max-h-none overflow-y-auto lg:overflow-visible pr-1 lg:pr-0 glass-scrollbar">
                {upcomingExams.map((ex, idx) => {
                  const timing = getExamTimingInfo(ex, now);
                  const isExamLive = timing.state === 'live';
                  const isExamDone = timing.state === 'completed';

                  return (
                    <div
                      key={`${ex.subjectCode}-${ex.isoDate || ex.dateStr}-${idx}`}
                      className={`spine-inset border p-3 flex items-center justify-between gap-3 ${
                        isExamLive
                          ? 'border-[#2D46C9]/55 ring-1 ring-[#2D46C9]/30'
                          : 'border-[var(--border-subtle)]'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-[var(--text-ink)]">
                            {ex.subjectShort}
                          </span>
                          {isExamLive ? (
                            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tnum bg-[#2D46C9]/15 text-[#2D46C9] dark:text-[#6F8BFF]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#2D46C9] dark:bg-[#6F8BFF] animate-pulse" />
                              Live · {timing.minsRemaining}m
                            </span>
                          ) : isExamDone ? (
                            <span
                              className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                color: 'var(--status-safe)',
                                backgroundColor: 'var(--status-safe-bg)',
                              }}
                            >
                              <Check className="h-2.5 w-2.5" />
                              Completed
                            </span>
                          ) : (
                            timing.daysAway !== null &&
                            timing.daysAway >= 0 && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold tnum"
                                style={{
                                  color: 'var(--brand-spine)',
                                  backgroundColor: 'var(--brand-soft)',
                                }}
                              >
                                {timing.daysAway === 0 ? 'Today' : `${timing.daysAway}d`}
                              </span>
                            )
                          )}
                        </div>
                        <div className="tnum text-[11px] text-[var(--text-mute)] truncate">
                          {ex.fromTime}–{ex.toTime}
                          {ex.location ? ` · ${ex.location}` : ''}
                        </div>
                      </div>

                      <div
                        className={`shrink-0 rounded-[14px] px-3 py-1.5 text-center shadow-sm ${
                          isExamLive
                            ? 'bg-[#2D46C9] text-white'
                            : isExamDone
                              ? 'bg-[var(--bg-paper)] border border-[var(--border-rule)] text-[var(--text-secondary)]'
                              : 'bg-[var(--brand-spine)] text-white'
                        }`}
                      >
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
                        {formatDateDdMmYyyy(ev.fromDate, eventDateOrder)} · {ev.startTime}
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
