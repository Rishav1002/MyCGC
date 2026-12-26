'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Check, Clock, FileSpreadsheet, MapPin } from 'lucide-react';
import { computeExamStats, getExamTimingInfo } from '@/lib/attendance-math';
import { formatDateDdMmYyyy } from '@/lib/format';
import { DashboardSkeleton } from '@/components/Skeletons';
import type { PortalSnapshot } from '@/types/portal';

const ResultsPanel = dynamic(
  () => import('@/components/hub/ResultsPanel').then((m) => m.ResultsPanel),
  { loading: () => <DashboardSkeleton label="Loading results…" /> },
);

interface ExamsViewProps {
  snapshot: PortalSnapshot;
  section: 'marks' | 'datesheet';
  animateKey?: number | string;
}

type ExamFilter = 'all' | 'upcoming' | 'completed';

/**
 * Neutral 26px Squircle Marks & Upcoming Exams View
 */
export function ExamsView({ snapshot, section, animateKey }: ExamsViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filter, setFilter] = useState<ExamFilter>('all');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const examStats = useMemo(() => computeExamStats(snapshot.exams), [snapshot.exams]);

  const enrichedExams = useMemo(() => {
    const now = new Date(nowMs);
    return examStats.sorted.map((ex, i) => ({
      exam: ex,
      gapDays: i > 0 ? (examStats.gaps[i - 1] ?? 0) : null,
      timing: getExamTimingInfo(ex, now),
    }));
  }, [examStats, nowMs]);

  const counts = useMemo(() => {
    let upcoming = 0;
    let completed = 0;
    let live = 0;
    for (const item of enrichedExams) {
      if (item.timing.state === 'completed') completed += 1;
      else if (item.timing.state === 'live') {
        live += 1;
        upcoming += 1;
      } else upcoming += 1;
    }
    return { all: enrichedExams.length, upcoming, completed, live };
  }, [enrichedExams]);

  const visibleExams = useMemo(() => {
    if (filter === 'all') return enrichedExams;
    if (filter === 'completed') {
      return enrichedExams.filter((item) => item.timing.state === 'completed');
    }
    return enrichedExams.filter((item) => item.timing.state !== 'completed');
  }, [enrichedExams, filter]);

  return (
    <div className="space-y-5">
      {section === 'marks' ? (
        <ResultsPanel snapshot={snapshot} animateKey={animateKey} />
      ) : (
        <div className="space-y-4">
          {enrichedExams.length === 0 ? (
            <div className="spine-card p-8 text-center space-y-2">
              <FileSpreadsheet className="mx-auto h-7 w-7 text-[var(--text-mute)]" />
              <div className="text-sm font-bold text-[var(--text-ink)]">
                No exam datesheet published
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="spine-segment" role="group" aria-label="Filter exams">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`spine-seg-btn tnum ${filter === 'all' ? 'active' : ''}`}
                  >
                    All ({counts.all})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('upcoming')}
                    className={`spine-seg-btn tnum ${filter === 'upcoming' ? 'active' : ''}`}
                  >
                    Upcoming ({counts.upcoming})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('completed')}
                    className={`spine-seg-btn tnum ${filter === 'completed' ? 'active' : ''}`}
                  >
                    Completed ({counts.completed})
                  </button>
                </div>

                {counts.live > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold bg-[#2D46C9]/15 text-[#2D46C9] dark:text-[#6F8BFF] border border-[#2D46C9]/30">
                    <span className="h-2 w-2 rounded-full bg-[#2D46C9] dark:bg-[#6F8BFF] animate-pulse" />
                    {counts.live} Live now
                  </span>
                )}
              </div>

              {visibleExams.length === 0 ? (
                <div className="spine-card p-8 text-center text-xs text-[var(--text-mute)]">
                  No {filter} exams to display.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {visibleExams.map(({ exam: ex, gapDays, timing }, i) => {
                    const tightPrep =
                      timing.state === 'upcoming' && gapDays !== null && gapDays <= 1;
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
                    const isLive = timing.state === 'live';
                    const isCompleted = timing.state === 'completed';

                    return (
                      <div
                        key={`${ex.subjectCode}-${ex.isoDate || ex.dateStr}-${ex.examType}-${i}`}
                        className={`spine-card p-4 sm:p-5 flex flex-col justify-between gap-3.5 transition-colors ${
                          isLive
                            ? 'ring-1 ring-[#2D46C9]/50 !border-[#2D46C9]/60'
                            : isCompleted
                              ? 'opacity-90'
                              : ''
                        }`}
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--bg-inset)] border border-[var(--border-rule)] text-[var(--text-ink)]">
                                {ex.subjectShort}
                              </span>
                              <span className="tnum text-xs text-[var(--text-mute)]">
                                {ex.subjectCode}
                              </span>
                              {gapDays !== null && timing.state === 'upcoming' && (
                                <span
                                  className="tnum rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                  style={{
                                    color: tightPrep
                                      ? 'var(--status-risk)'
                                      : 'var(--text-secondary)',
                                    backgroundColor: tightPrep
                                      ? 'var(--status-risk-bg)'
                                      : 'var(--bg-inset)',
                                  }}
                                >
                                  {gapDays}d gap
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isLive ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold bg-[#2D46C9]/15 text-[#2D46C9] dark:text-[#6F8BFF] border border-[#2D46C9]/30">
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#2D46C9] dark:bg-[#6F8BFF] animate-pulse" />
                                  Live · {timing.minsRemaining}m
                                </span>
                              ) : isCompleted ? (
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
                                timing.daysAway !== null &&
                                timing.daysAway >= 0 && (
                                  <span className="rounded-full px-2.5 py-1 text-[11px] font-bold tnum bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                                    {timing.daysAway === 0
                                      ? 'Today'
                                      : `${timing.daysAway}d`}
                                  </span>
                                )
                              )}
                            </div>
                          </div>

                          <div className="flex items-start justify-between gap-3">
                            <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)] leading-snug">
                              {ex.subjectName}
                            </h3>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tnum ${
                                isCompleted
                                  ? 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border border-[var(--border-rule)]'
                                  : 'bg-[var(--brand-soft)] text-[var(--brand-spine)]'
                              }`}
                            >
                              {formatDateDdMmYyyy(ex.isoDate || ex.dateStr)}
                            </span>
                          </div>

                          {isLive && (
                            <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--bg-inset)]">
                              <div
                                className="bar-fill h-full rounded-full bg-[#2D46C9] dark:bg-[#6F8BFF]"
                                style={{
                                  transform: `scaleX(${Math.max(0.04, Math.min(1, timing.progressPct / 100))})`,
                                }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="pt-3 border-t border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                          <span className="tnum inline-flex items-center gap-1.5 font-medium">
                            <Clock className="h-3.5 w-3.5 text-[var(--text-mute)] shrink-0" />
                            {ex.fromTime} to {ex.toTime}
                          </span>

                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <MapPin className="h-3.5 w-3.5 text-[var(--text-mute)] shrink-0" />
                              {venueLabel}
                            </span>
                            <span className="rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-mute)]">
                              {ex.examType}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
