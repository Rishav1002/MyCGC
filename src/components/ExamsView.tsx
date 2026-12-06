'use client';

import { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Clock, FileSpreadsheet, MapPin } from 'lucide-react';
import { computeExamStats } from '@/lib/attendance-math';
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

/**
 * Neutral 26px Squircle Marks & Up-Coming Exams View
 */
export function ExamsView({ snapshot, section, animateKey }: ExamsViewProps) {
  const examStats = useMemo(() => computeExamStats(snapshot.exams), [snapshot.exams]);

  return (
    <div className="space-y-5">
      {section === 'marks' ? (
        <ResultsPanel snapshot={snapshot} animateKey={animateKey} />
      ) : (
        <div className="space-y-4">
          {examStats.sorted.length === 0 ? (
            <div className="spine-card p-8 text-center space-y-2">
              <FileSpreadsheet className="mx-auto h-7 w-7 text-[var(--text-mute)]" />
              <div className="text-sm font-bold text-[var(--text-ink)]">
                No exam datesheet published
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {examStats.sorted.map((ex, i) => {
                const gapDays = i > 0 ? examStats.gaps[i - 1] ?? 0 : null;
                const tightPrep = gapDays !== null && gapDays <= 1;
                const rawBlock = ex.blockNo?.replace(/^block\s*(?:no\.?)?\s*:?\s*/i, '').trim();
                const hasCleanBlock = Boolean(
                  rawBlock && !/^[-—]+$/.test(rawBlock) && rawBlock.toUpperCase() !== 'TBA',
                );
                const venueLabel = hasCleanBlock
                  ? `${ex.location} · Block ${rawBlock}`
                  : ex.location || 'TBA';

                return (
                  <div
                    key={`${ex.subjectCode}-${ex.isoDate}`}
                    className="spine-card p-4 sm:p-5 flex flex-col justify-between gap-3.5"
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
                          {gapDays !== null && (
                            <span
                              className="tnum rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                color: tightPrep ? 'var(--status-risk)' : 'var(--text-secondary)',
                                backgroundColor: tightPrep
                                  ? 'var(--status-risk-bg)'
                                  : 'var(--bg-inset)',
                              }}
                            >
                              {gapDays}d gap
                            </span>
                          )}
                        </div>

                        <span className="shrink-0 rounded-full px-3 py-1 text-xs font-extrabold tnum bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                          {formatDateDdMmYyyy(ex.isoDate || ex.dateStr)}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)] leading-snug">
                        {ex.subjectName}
                      </h3>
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
        </div>
      )}
    </div>
  );
}
