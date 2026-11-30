'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Coffee, LayoutGrid, List, MapPin, User } from 'lucide-react';
import {
  buildFacultyDirectory,
  getNextRoutineSlot,
  normalizeLectureKind,
  resolveFacultyName,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import { toTitleCase } from '@/lib/format';
import type { PortalSnapshot, RoutineSlot } from '@/types/portal';

function formatMins24h(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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
  isDark?: boolean;
}

/**
 * Schedule View:
 * Day selector (Mon to Sun) with today highlighted, time as primary axis,
 * and clean Week grid without type noise.
 */
export function RoutineView({ snapshot }: RoutineViewProps) {
  const todayDayIdx = useMemo(() => new Date().getDay(), []);

  const [selectedDay, setSelectedDay] = useState<number>(() => todayDayIdx);
  const [viewMode, setViewMode] = useState<'cards' | 'grid'>('cards');

  const facultyDir = useMemo(() => buildFacultyDirectory(snapshot), [snapshot]);

  // Backfill missing weeklyRoutine rooms from matching dailyRoutine or same-subject slots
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

  const { live, next } = useMemo(() => {
    if (selectedDay !== todayDayIdx) return { live: null, next: null };
    return getNextRoutineSlot(daySlots);
  }, [daySlots, selectedDay, todayDayIdx]);

  const timeBands = useMemo(() => {
    const map = new Map<string, number>();
    for (const slot of snapshot.weeklyRoutine) {
      if (slot.dayIndex < 0 || slot.dayIndex > 6) continue;
      if (!map.has(slot.timeRange)) {
        map.set(slot.timeRange, slot.startMins);
      }
    }
    return [...map.entries()]
      .sort((a, b) => a[1] - b[1])
      .map(([range]) => range);
  }, [snapshot.weeklyRoutine]);

  const selectedDayMeta = DAYS.find((d) => d.idx === selectedDay) ?? DAYS[0];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Controls Bar */}
      <div className="spine-card p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-ink)] truncate">
              {viewMode === 'grid' ? 'Weekly Schedule' : selectedDayMeta.full}
            </h2>
            {viewMode === 'cards' && (
              <span className="rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] tnum shrink-0">
                {daySlots.length} {daySlots.length === 1 ? 'lecture' : 'lectures'}
              </span>
            )}
          </div>

          <div className="spine-segment shrink-0">
            <button
              type="button"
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

        {/* Cleanly proportioned Day Filter Pills (7-col compact grid on phones, compact flex pills on sm+) */}
        <div className="grid grid-cols-7 gap-1 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          {DAYS.map((d) => {
            const active = selectedDay === d.idx && viewMode === 'cards';
            const isToday = d.idx === todayDayIdx;
            const count = snapshot.weeklyRoutine.filter((s) => s.dayIndex === d.idx).length;
            return (
              <button
                key={d.idx}
                type="button"
                onClick={() => {
                  setSelectedDay(d.idx);
                  if (viewMode === 'grid') setViewMode('cards');
                }}
                aria-label={`${d.full}, ${count} lectures`}
                className={`relative min-h-[46px] sm:min-h-[38px] sm:w-auto sm:min-w-[84px] rounded-[14px] sm:rounded-full px-1 sm:px-3.5 py-1.5 sm:py-2 border transition-colors flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-0 ${
                  active
                    ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)] shadow-sm'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold leading-none">
                  {isToday && (
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        active ? 'bg-white' : 'bg-[var(--brand-spine)]'
                      }`}
                    />
                  )}
                  <span>{d.short}</span>
                </span>
                <span
                  className={`sm:ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold leading-none tnum ${
                    active
                      ? 'bg-black/15 text-[#101218]'
                      : 'bg-[var(--bg-paper)] text-[var(--text-mute)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {viewMode === 'cards' ? (
        daySlots.length === 0 ? (
          <div className="spine-card p-8 text-center space-y-2">
            <CalendarDays className="mx-auto h-7 w-7 text-[var(--text-mute)]" />
            <div className="text-sm font-bold text-[var(--text-ink)]">
              No lectures scheduled on {selectedDayMeta.full}
            </div>
            <p className="text-xs text-[var(--text-mute)]">
              Select another day above or switch to Week grid.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {daySlots.map((slot, idx) => {
              const isLive = live === slot;
              const isNext = next === slot;
              const isLast = idx === daySlots.length - 1;
              const durationMins = Math.max(0, slot.endMins - slot.startMins);

              const nextSlot = !isLast ? daySlots[idx + 1] : null;
              const gapMins =
                nextSlot && slot.endMins > 0 && nextSlot.startMins > 0
                  ? nextSlot.startMins - slot.endMins
                  : 0;
              const hasBreakAfter = gapMins > 15;

              const timeParts = slot.timeRange.split(/\s*(?:to|-|–)\s*/i);
              const startLabel =
                slot.startMins > 0 ? formatMins24h(slot.startMins) : (timeParts[0] || slot.timeRange).trim();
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
              const facultyDisplay =
                resolvedFac && resolvedFac !== 'Faculty' ? resolvedFac : '';

              return (
                <div key={`${slot.dayIndex}-${slot.index}-${slot.timeRange}-${slot.subjectShort}`}>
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
                      {/* Row 1: Short-code chip + Live/Up-next pill & duration */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--bg-inset)] text-[var(--text-ink)] border border-[var(--border-rule)]">
                            {slot.subjectShort}
                          </span>
                          {isLive && (
                            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold bg-[#2D46C9] text-white">
                              Live
                            </span>
                          )}
                          {isNext && !isLive && (
                            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                              Up next
                            </span>
                          )}
                        </div>
                        {durationMins > 0 && (
                          <span className="tnum text-[11px] font-semibold text-[var(--text-mute)] shrink-0">
                            {durationMins} min
                          </span>
                        )}
                      </div>

                      {/* Row 2: Unclipped Full Subject Name */}
                      <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--text-ink)] break-words">
                        {subjectTitle}
                      </h3>

                      {/* Row 3: Room & Full Faculty Footer */}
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

                  {/* Inline Break Pill (gap > 15 mins) */}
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
                  <th className="px-2 py-2 text-xs font-semibold text-[var(--text-mute)]">
                    Time
                  </th>
                  {DAYS.map((d) => (
                    <th
                      key={d.idx}
                      className={`px-2 py-2 text-xs font-bold ${
                        d.idx === todayDayIdx
                          ? 'text-[var(--brand-spine)]'
                          : 'text-[var(--text-ink)]'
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
    </div>
  );
}
