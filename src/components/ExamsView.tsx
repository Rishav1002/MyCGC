'use client';

import { useMemo, useState } from 'react';
import { Clock, FileSpreadsheet, MapPin } from 'lucide-react';
import { computeExamStats } from '@/lib/attendance-math';
import { formatDateDdMmYyyy } from '@/lib/format';
import { RingGauge } from '@/components/Charts';
import { CountUp } from '@/components/CountUp';
import type { PortalSnapshot } from '@/types/portal';

interface ExamsViewProps {
  snapshot: PortalSnapshot;
  section: 'marks' | 'datesheet';
  animateKey?: number | string;
}

/**
 * Neutral 26px Squircle Marks & Up-Coming Exams View
 */
export function ExamsView({ snapshot, section, animateKey }: ExamsViewProps) {
  const semesters = useMemo(() => {
    const uniq = Array.from(new Set(snapshot.results.map((r) => r.semester)));
    return uniq.length > 0 ? uniq : [snapshot.identity.semester || '1'];
  }, [snapshot.results, snapshot.identity.semester]);

  const [selectedSem, setSelectedSem] = useState<string>(() => semesters[0]);

  const examTypesForSem = useMemo(() => {
    const matches = snapshot.results
      .filter((r) => r.semester === selectedSem)
      .map((r) => r.examType);
    return matches.length > 0 ? matches : ['MST-1', 'MST-2'];
  }, [snapshot.results, selectedSem]);

  const [selectedExamType, setSelectedExamType] = useState<string>(
    () => examTypesForSem[examTypesForSem.length - 1] ?? 'MST-2',
  );

  const activeResultGroup = useMemo(() => {
    const exact = snapshot.results.find(
      (r) => r.semester === selectedSem && r.examType === selectedExamType,
    );
    if (exact) return exact;
    return (
      snapshot.results.find((r) => r.semester === selectedSem) ??
      snapshot.results[0] ??
      null
    );
  }, [snapshot.results, selectedSem, selectedExamType]);

  const marksSummary = useMemo(() => {
    if (!activeResultGroup) {
      return { obtained: 0, total: 0, pct: 0, passCount: 0 };
    }
    let obtained = 0;
    let total = 0;
    let passCount = 0;
    for (const s of activeResultGroup.subjects) {
      obtained += s.obtainedMarks;
      total += s.totalMarks;
      if (!s.isAbsent && s.status.toLowerCase() !== 'fail') {
        passCount += 1;
      }
    }
    const pct = total > 0 ? (obtained / total) * 100 : 0;
    return { obtained, total, pct, passCount };
  }, [activeResultGroup]);

  const examStats = useMemo(() => computeExamStats(snapshot.exams), [snapshot.exams]);

  return (
    <div className="space-y-5">
      {section === 'marks' ? (
        <div className="space-y-4">
          {/* Semester + MST-1 / MST-2 Filter Bar */}
          <div className="spine-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-[var(--text-mute)] mr-1">
                Semester:
              </span>
              {semesters.map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => {
                    setSelectedSem(sem);
                    const types = snapshot.results
                      .filter((r) => r.semester === sem)
                      .map((r) => r.examType);
                    if (types.length > 0 && !types.includes(selectedExamType)) {
                      setSelectedExamType(types[types.length - 1]);
                    }
                  }}
                  className={`tnum min-h-[36px] rounded-full px-3.5 text-xs font-semibold border transition-colors ${
                    selectedSem === sem
                      ? 'bg-[var(--brand-spine)] text-[var(--brand-ink)] border-[var(--brand-spine)]'
                      : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                  }`}
                >
                  {sem}
                </button>
              ))}
            </div>

            <div className="spine-segment">
              {examTypesForSem.map((et) => (
                <button
                  key={et}
                  type="button"
                  onClick={() => setSelectedExamType(et)}
                  className={`spine-seg-btn ${
                    activeResultGroup?.examType === et ? 'active' : ''
                  }`}
                >
                  {et}
                </button>
              ))}
            </div>
          </div>

          {!activeResultGroup ? (
            <div className="spine-card p-8 text-center text-xs text-[var(--text-mute)]">
              No exam result rows returned by the portal yet.
            </div>
          ) : (
            <>
              <div className="spine-card p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6">
                <RingGauge
                  value={marksSummary.pct}
                  size={112}
                  strokeWidth={10}
                  status={
                    marksSummary.pct >= 75
                      ? 'safe'
                      : marksSummary.pct >= 50
                        ? 'warning'
                        : 'critical'
                  }
                  decimals={2}
                  animateKey={animateKey}
                />

                <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
                  <div className="spine-inset p-3 border border-[var(--border-rule)]">
                    <div className="text-xs text-[var(--text-mute)]">Obtained</div>
                    <div className="mt-1 text-xl font-bold font-display text-[var(--text-ink)] tnum">
                      <CountUp value={marksSummary.obtained} replayKey={animateKey} /> of {marksSummary.total}
                    </div>
                  </div>
                  <div className="spine-inset p-3 border border-[var(--border-rule)]">
                    <div className="text-xs text-[var(--text-mute)]">Cleared</div>
                    <div className="mt-1 text-xl font-bold font-display tnum" style={{ color: 'var(--status-safe)' }}>
                      <CountUp value={marksSummary.passCount} replayKey={animateKey} /> of {activeResultGroup.subjects.length}
                    </div>
                  </div>
                  <div className="spine-inset p-3 border border-[var(--border-rule)]">
                    <div className="text-xs text-[var(--text-mute)]">SGPA</div>
                    <div className="mt-1 text-xl font-bold font-display text-[var(--brand-spine)] tnum">
                      {activeResultGroup.spi || snapshot.identity.cgpa}
                    </div>
                  </div>
                  <div className="spine-inset p-3 border border-[var(--border-rule)]">
                    <div className="text-xs text-[var(--text-mute)]">Exam</div>
                    <div className="mt-1 text-sm font-bold text-[var(--text-ink)] truncate tnum">
                      {activeResultGroup.seatNo || activeResultGroup.examType}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {activeResultGroup.subjects.map((sub, i) => {
                  const pct =
                    sub.totalMarks > 0 ? (sub.obtainedMarks / sub.totalMarks) * 100 : 0;
                  return (
                    <div
                      key={`${sub.subjectCode}-${i}`}
                      className="spine-card p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-[var(--text-ink)]">
                            {sub.fullName}
                          </h4>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--bg-inset)] border border-[var(--border-rule)] text-[var(--text-secondary)]">
                              {sub.shortCode}
                            </span>
                            <span className="tnum text-xs text-[var(--text-mute)]">
                              {sub.subjectCode}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="tnum text-lg font-bold font-display text-[var(--text-ink)]">
                            {sub.obtainedMarks}
                            <span className="text-xs font-normal text-[var(--text-mute)]">
                              /{sub.totalMarks}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
                        <div
                          className="bar-fill h-full rounded-full"
                          style={{
                            transform: `scaleX(${Math.max(0.02, Math.min(1, pct / 100))})`,
                            backgroundColor: sub.isAbsent
                              ? 'var(--status-risk-fill)'
                              : 'var(--brand-spine)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Up-Coming Exams Responsive Grid */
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
                const hasCleanBlock = Boolean(rawBlock && !/^[-—]+$/.test(rawBlock) && rawBlock.toUpperCase() !== 'TBA');
                const venueLabel = hasCleanBlock ? `${ex.location} · Block ${rawBlock}` : ex.location || 'TBA';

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
