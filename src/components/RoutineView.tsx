'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, Clock, LayoutGrid, List, MapPin, UserRound } from 'lucide-react';
import {
  buildFacultyDirectory,
  getNextRoutineSlot,
  normalizeLectureKind,
  resolveFacultyName,
} from '@/lib/attendance-math';
import type { PortalSnapshot, RoutineSlot } from '@/types/portal';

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

        {/* All 7 Days (Mon-Sun) always visible cleanly without horizontal cutoff */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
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
                className={`relative min-h-[46px] sm:min-h-[40px] rounded-[14px] sm:rounded-full px-1 sm:px-2.5 py-1.5 border transition-colors flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 ${
                  active
                    ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)] shadow-sm'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                <span className="text-[11px] sm:text-xs font-bold leading-none">{d.short}</span>
                <span
                  className={`tnum text-[10px] sm:text-[11px] leading-none ${
                    active ? 'text-white/85' : 'text-[var(--text-mute)]'
                  }`}
                >
                  {count}
                </span>
                {isToday && (
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full sm:ml-0.5 ${
                      active ? 'bg-white' : 'bg-[var(--brand-spine)]'
                    }`}
                  />
                )}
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
          <div className="spine-card overflow-hidden divide-y divide-[var(--border-rule)]">
            {daySlots.map((slot) => {
              const isLive = live === slot;
              const isNext = next === slot;
              const stripe = isLive || isNext ? 'var(--brand-spine)' : 'var(--border-strong)';
              const durationMins = Math.max(0, slot.endMins - slot.startMins);
              const isDoubleLab = durationMins >= 85;

              return (
                <div
                  key={`${slot.dayIndex}-${slot.index}-${slot.timeRange}-${slot.subjectShort}`}
                  className={`flex items-stretch ${isDoubleLab ? 'min-h-[96px]' : 'min-h-[72px]'}`}
                >
                  <div className="w-1 shrink-0" style={{ backgroundColor: stripe }} />
                  <div className="flex-1 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-start md:items-center">
                    {/* Time + Duration */}
                    <div className="md:col-span-3 flex items-center justify-between md:block gap-2">
                      <div className="tnum text-sm font-bold text-[var(--text-ink)] inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-[var(--text-mute)] shrink-0" />
                        <span>{slot.timeRange}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-mute)] tnum md:mt-0.5">
                        {durationMins > 0 ? `${durationMins} min` : slot.lectureType}
                      </div>
                    </div>

                    {/* Subject Details */}
                    <div className="md:col-span-5 space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--bg-inset)] text-[var(--text-ink)] border border-[var(--border-rule)]">
                          {slot.subjectShort}
                        </span>
                        <span className="text-xs text-[var(--text-mute)]">
                          {slot.lectureType}
                        </span>
                        {isLive && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              color: 'var(--status-safe)',
                              backgroundColor: 'var(--status-safe-bg)',
                            }}
                          >
                            Live now
                          </span>
                        )}
                        {isNext && !isLive && (
                          <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                            Up next
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-[var(--text-ink)] leading-snug">
                        {slot.subjectName}
                      </h3>
                    </div>

                    {/* Room & Faculty */}
                    <div className="md:col-span-4 pt-2 border-t border-[var(--border-subtle)] md:border-0 md:pt-0 flex flex-wrap md:flex-col md:items-end justify-between gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-ink)]">
                        <MapPin className="h-3.5 w-3.5 text-[var(--text-mute)] shrink-0" />
                        {resolveRoom(slot) || '—'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--text-mute)]">
                        <UserRound className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {resolveFacultyName(slot.subjectShort, slot.faculty, facultyDir) || 'Faculty pending'}
                        </span>
                      </span>
                    </div>
                  </div>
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
