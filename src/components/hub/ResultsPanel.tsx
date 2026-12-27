'use client';

import { useMemo, useState } from 'react';
import { Award, ChevronsUpDown, TrendingUp } from 'lucide-react';
import { RingGauge } from '@/components/Charts';
import { CountUp } from '@/components/CountUp';
import { getSemesterNumber, normalizeSemesterLabel } from '@/lib/attendance-math';
import type {
  ExamResultGroup,
  FinalProvisionalResult,
  PortalSnapshot,
} from '@/types/portal';

interface ResultsPanelProps {
  snapshot: PortalSnapshot;
  animateKey?: number | string;
}

function formatExamLabel(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  if (/^(?:final\s*exam|end[\s-]*sem|final)$/i.test(trimmed)) return 'End-Sem';
  const mstMatch = trimmed.match(/^mst[\s-]*(\d+)$/i);
  if (mstMatch) return `MST-${mstMatch[1]}`;
  return trimmed;
}

export function ResultsPanel({ snapshot, animateKey }: ResultsPanelProps) {
  const allResultGroups = useMemo<ExamResultGroup[]>(() => {
    const byKey = new Map<string, ExamResultGroup>();
    const add = (g: ExamResultGroup, overwrite: boolean) => {
      const sem = normalizeSemesterLabel(g.semester) || g.semester || 'Sem 1';
      const examType = (g.examType || '').trim();
      if (!examType || !g.subjects.length) return;
      const key = `${sem.toLowerCase()}||${examType.toLowerCase()}`;
      if (overwrite || !byKey.has(key)) {
        byKey.set(key, { ...g, semester: sem, examType });
      }
    };
    for (const arch of Object.values(snapshot.semesterArchives ?? {})) {
      for (const g of arch.results ?? []) add(g, false);
    }
    for (const g of snapshot.results ?? []) add(g, true);
    return Array.from(byKey.values()).sort((a, b) => {
      const diff = getSemesterNumber(a.semester) - getSemesterNumber(b.semester);
      return diff !== 0 ? diff : a.examType.localeCompare(b.examType);
    });
  }, [snapshot.results, snapshot.semesterArchives]);

  const allFinalResults = useMemo<FinalProvisionalResult[]>(() => {
    const byKey = new Map<string, FinalProvisionalResult>();
    const add = (r: FinalProvisionalResult, overwrite: boolean) => {
      const sem = normalizeSemesterLabel(r.semester) || r.semester || 'Latest Semester';
      const key = sem.toLowerCase();
      if (overwrite || !byKey.has(key)) {
        byKey.set(key, { ...r, semester: sem });
      }
    };
    for (const arch of Object.values(snapshot.semesterArchives ?? {})) {
      for (const r of arch.finalResults ?? []) add(r, false);
    }
    for (const r of snapshot.finalResults ?? []) add(r, true);
    return Array.from(byKey.values()).sort(
      (a, b) => getSemesterNumber(a.semester) - getSemesterNumber(b.semester),
    );
  }, [snapshot.finalResults, snapshot.semesterArchives]);

  const sortedSpiCpiHistory = useMemo(
    () =>
      [...(snapshot.spiCpiHistory ?? [])].sort(
        (a, b) => getSemesterNumber(a.semester) - getSemesterNumber(b.semester),
      ),
    [snapshot.spiCpiHistory],
  );

  const spiCpiBySem = useMemo(() => {
    const map = new Map<string, { spi: number; cpi: number; status?: string }>();
    for (const item of sortedSpiCpiHistory) {
      const sem = normalizeSemesterLabel(item.semester) || item.semester;
      map.set(sem.toLowerCase(), {
        spi: item.spi,
        cpi: item.cpi,
        status: item.status,
      });
    }
    return map;
  }, [sortedSpiCpiHistory]);

  const semesters = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw?: string) => {
      const norm = normalizeSemesterLabel(raw);
      if (!norm) return;
      const key = norm.toLowerCase();
      if (!map.has(key)) map.set(key, norm);
    };
    for (const g of allResultGroups) add(g.semester);
    for (const r of allFinalResults) add(r.semester);
    for (const s of snapshot.resultSemesters ?? []) add(s);
    for (const s of snapshot.spiCpiHistory ?? []) add(s.semester);
    for (const arch of Object.values(snapshot.semesterArchives ?? {})) {
      add(arch.semester);
    }
    add(snapshot.identity.semester);

    const list = Array.from(map.values()).sort(
      (a, b) => getSemesterNumber(a) - getSemesterNumber(b),
    );
    return list.length > 0 ? list : [normalizeSemesterLabel(snapshot.identity.semester) || 'Sem 1'];
  }, [
    allResultGroups,
    allFinalResults,
    snapshot.resultSemesters,
    snapshot.spiCpiHistory,
    snapshot.semesterArchives,
    snapshot.identity.semester,
  ]);

  // Default to the latest semester that actually has internal marks (avoids landing on empty Sem 2)
  const defaultSem = useMemo(() => {
    const semsWithMarks = semesters.filter((sem) =>
      allResultGroups.some((g) => g.semester.toLowerCase() === sem.toLowerCase()),
    );
    if (semsWithMarks.length > 0) {
      return semsWithMarks[semsWithMarks.length - 1];
    }
    const semsWithFinal = semesters.filter((sem) =>
      allFinalResults.some((r) => r.semester.toLowerCase() === sem.toLowerCase()),
    );
    if (semsWithFinal.length > 0) {
      return semsWithFinal[semsWithFinal.length - 1];
    }
    return semesters[semesters.length - 1] ?? 'Sem 1';
  }, [semesters, allResultGroups, allFinalResults]);

  const [selectedSemState, setSelectedSem] = useState<string | null>(null);
  const selectedSem =
    selectedSemState && semesters.includes(selectedSemState)
      ? selectedSemState
      : defaultSem;

  const examTypesForSem = useMemo(() => {
    const matches = allResultGroups
      .filter((r) => r.semester.toLowerCase() === selectedSem.toLowerCase())
      .map((r) => r.examType);
    return Array.from(new Set(matches));
  }, [allResultGroups, selectedSem]);

  const [selectedExamType, setSelectedExamType] = useState<string>('');
  const [resultsMode, setResultsMode] = useState<'internal' | 'final'>('internal');

  const effectiveExamType =
    selectedExamType && examTypesForSem.includes(selectedExamType)
      ? selectedExamType
      : (examTypesForSem[examTypesForSem.length - 1] ?? '');

  const activeResultGroup = useMemo(() => {
    const inSem = allResultGroups.filter(
      (r) => r.semester.toLowerCase() === selectedSem.toLowerCase(),
    );
    if (inSem.length === 0) return null;
    return (
      inSem.find((r) => r.examType === effectiveExamType) ??
      inSem[inSem.length - 1] ??
      null
    );
  }, [allResultGroups, selectedSem, effectiveExamType]);

  const selectedSemSpi = useMemo(() => {
    if (activeResultGroup?.spi) return activeResultGroup.spi;
    const entry = spiCpiBySem.get(selectedSem.toLowerCase());
    if (entry && entry.spi > 0) return entry.spi.toFixed(2);
    return snapshot.identity.cgpa || '—';
  }, [activeResultGroup, spiCpiBySem, selectedSem, snapshot.identity.cgpa]);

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

  const finalSpiOnlyEntries = useMemo(() => {
    const hasSubjectResult = new Set(
      allFinalResults.map((r) => r.semester.toLowerCase()),
    );
    return sortedSpiCpiHistory.filter((item) => {
      const norm = normalizeSemesterLabel(item.semester) || item.semester;
      return !hasSubjectResult.has(norm.toLowerCase());
    });
  }, [allFinalResults, sortedSpiCpiHistory]);

  const latestCpi =
    sortedSpiCpiHistory.length > 0
      ? sortedSpiCpiHistory[sortedSpiCpiHistory.length - 1].cpi.toFixed(2)
      : null;

  const handleSelectSemester = (sem: string) => {
    setSelectedSem(sem);
    setResultsMode('internal');
    const types = allResultGroups
      .filter((r) => r.semester.toLowerCase() === sem.toLowerCase())
      .map((r) => r.examType);
    setSelectedExamType(types.length > 0 ? types[types.length - 1] : '');
  };

  return (
    <div className="space-y-4">
      {/* Option A3 Unified Control Card */}
      <div className="spine-card p-3 sm:p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div
            data-no-tab-swipe
            className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] p-[3px]"
          >
            <div className="relative inline-flex items-center">
              <select
                value={selectedSem}
                onFocus={() => setResultsMode('internal')}
                onChange={(e) => handleSelectSemester(e.target.value)}
                aria-label="Select semester"
                className={`h-8 w-auto rounded-full pl-3 pr-7 text-xs font-bold appearance-none cursor-pointer transition-colors tnum focus:outline-none focus:ring-2 focus:ring-[#F08A38]/40 ${
                  resultsMode === 'internal'
                    ? 'bg-[var(--brand-spine)] text-white dark:text-[#101218]'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-ink)]'
                }`}
              >
                {semesters.map((sem) => (
                  <option
                    key={sem}
                    value={sem}
                    className="bg-[var(--bg-paper-solid)] text-[var(--text-ink)]"
                  >
                    {sem}
                  </option>
                ))}
              </select>
              <ChevronsUpDown
                className={`pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${
                  resultsMode === 'internal'
                    ? 'text-white/90 dark:text-[#101218]/80'
                    : 'text-[var(--text-mute)]'
                }`}
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              onClick={() => setResultsMode('final')}
              className={`h-8 px-3 rounded-full text-xs whitespace-nowrap transition-colors cursor-pointer ${
                resultsMode === 'final'
                  ? 'bg-[var(--brand-spine)] text-white dark:text-[#101218] font-bold'
                  : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-ink)] font-semibold'
              }`}
            >
              Final Result
            </button>
          </div>

          {resultsMode === 'internal' ? (
            activeResultGroup && (
              <span className="text-[11px] font-semibold text-[var(--text-mute)] tnum shrink-0">
                {activeResultGroup.subjects.length}{' '}
                {activeResultGroup.subjects.length === 1 ? 'subject' : 'subjects'}
              </span>
            )
          ) : (
            <span className="text-[11px] font-semibold text-[var(--text-mute)] tnum shrink-0">
              {latestCpi ? `CGPA ${latestCpi}` : 'All Sems'}
            </span>
          )}
        </div>

        {resultsMode === 'internal' && examTypesForSem.length > 0 && (
          <div className="pt-2.5 border-t border-[var(--border-rule)] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-mute)]">Exam</span>
            <div className="relative inline-flex items-center" data-no-tab-swipe>
              <select
                value={effectiveExamType}
                onChange={(e) => setSelectedExamType(e.target.value)}
                aria-label="Select exam type"
                className="h-8 w-auto rounded-full bg-[var(--bg-inset)] border border-[var(--border-strong)] pl-3 pr-7 text-xs font-bold text-[var(--text-ink)] appearance-none cursor-pointer transition-colors hover:border-[var(--brand-spine)]/60 focus:outline-none focus:ring-2 focus:ring-[#F08A38]/40 focus:border-[#F08A38]"
              >
                {examTypesForSem.map((et) => (
                  <option
                    key={et}
                    value={et}
                    className="bg-[var(--bg-paper-solid)] text-[var(--text-ink)]"
                  >
                    {formatExamLabel(et)}
                  </option>
                ))}
              </select>
              <ChevronsUpDown
                className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-mute)]"
                aria-hidden="true"
              />
            </div>
          </div>
        )}
      </div>

      {sortedSpiCpiHistory.length > 0 && (
        <div className="spine-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-[var(--text-ink)] inline-flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-[var(--brand-spine)]" />
              <span>Semester SPI &amp; CPI Trend</span>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 text-[var(--brand-spine)]">
                <span className="w-2 h-2 rounded-full bg-[var(--brand-spine)]" />
                SPI
              </span>
              <span className="inline-flex items-center gap-1" style={{ color: 'var(--status-safe)' }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--status-safe-fill)' }} />
                CPI
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tnum">
            {sortedSpiCpiHistory.map((item) => {
              const norm = normalizeSemesterLabel(item.semester) || item.semester;
              return (
                <button
                  key={norm}
                  type="button"
                  onClick={() => handleSelectSemester(norm)}
                  className={`text-left spine-inset border p-3 space-y-1 transition-colors ${
                    resultsMode === 'internal' &&
                    selectedSem.toLowerCase() === norm.toLowerCase()
                      ? 'border-[var(--brand-spine)]/60'
                      : 'border-[var(--border-subtle)] hover:border-[var(--border-rule)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[var(--text-ink)]">{norm}</span>
                    {item.status && (
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[9.5px] font-bold"
                        style={{ color: 'var(--status-safe)', backgroundColor: 'var(--status-safe-bg)' }}
                      >
                        {item.status}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-2 pt-0.5">
                    <span className="text-xs text-[var(--text-mute)]">
                      SPI <strong className="text-[var(--brand-spine)]">{item.spi.toFixed(2)}</strong>
                    </span>
                    <span className="text-xs text-[var(--text-mute)]">
                      CPI <strong style={{ color: 'var(--status-safe)' }}>{item.cpi.toFixed(2)}</strong>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-paper)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--brand-spine)]"
                      style={{ width: `${Math.min(100, Math.max(0, item.spi * 10))}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {resultsMode === 'final' ? (
        <div className="space-y-4">
          {allFinalResults.length === 0 && finalSpiOnlyEntries.length === 0 ? (
            <div className="spine-card p-8 text-center space-y-2">
              <Award className="mx-auto h-7 w-7 text-[var(--text-mute)]" />
              <div className="text-sm font-bold text-[var(--text-ink)]">
                No Provisional Final Result Published Yet
              </div>
              <p className="text-xs text-[var(--text-mute)]">
                Run a Full Sync to fetch all Semester Results.
              </p>
            </div>
          ) : (
            <>
              {allFinalResults.map((res, rIdx) => (
                <div key={`${res.semester}-${rIdx}`} className="spine-card p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-rule)]">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)]">
                        {res.semester} · Provisional Result
                      </h3>
                      {res.examSession && (
                        <p className="text-xs text-[var(--text-mute)]">{res.examSession}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 tnum">
                      {res.status && (
                        <span
                          className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                          style={{
                            color:
                              /fail|reappear|ab/i.test(res.status)
                                ? 'var(--status-risk)'
                                : 'var(--status-safe)',
                            backgroundColor:
                              /fail|reappear|ab/i.test(res.status)
                                ? 'var(--status-risk-bg)'
                                : 'var(--status-safe-bg)',
                          }}
                        >
                          {res.status}
                        </span>
                      )}
                      {res.sgpa && (
                        <span className="rounded-full px-3 py-1 text-xs font-bold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                          SGPA {res.sgpa}
                        </span>
                      )}
                      {res.cgpa && (
                        <span
                          className="rounded-full px-3 py-1 text-xs font-bold"
                          style={{ color: 'var(--status-safe)', backgroundColor: 'var(--status-safe-bg)' }}
                        >
                          CGPA {res.cgpa}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {res.subjects.map((sub, sIdx) => (
                      <div
                        key={`${sub.subjectCode}-${sIdx}`}
                        className="spine-inset border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-ink)] truncate">
                            {sub.subjectName}
                          </div>
                          <div className="text-[11px] text-[var(--text-mute)] tnum">
                            {sub.subjectCode}
                            {sub.credits ? ` · ${sub.credits} cr` : ''}
                          </div>
                        </div>
                        <span
                          className="shrink-0 rounded-full px-3 py-1 text-xs font-extrabold tnum"
                          style={{
                            color:
                              sub.grade === 'F' || sub.grade === 'AB'
                                ? 'var(--status-risk)'
                                : 'var(--status-safe)',
                            backgroundColor:
                              sub.grade === 'F' || sub.grade === 'AB'
                                ? 'var(--status-risk-bg)'
                                : 'var(--status-safe-bg)',
                          }}
                        >
                          {sub.grade}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {finalSpiOnlyEntries.map((item) => {
                const norm = normalizeSemesterLabel(item.semester) || item.semester;
                return (
                  <div
                    key={`spi-summary-${norm}`}
                    className="spine-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-[var(--text-ink)]">
                        {norm} · Semester Summary
                      </h3>
                      <p className="text-xs text-[var(--text-mute)]">
                        Grade sheet not yet returned by ERP · SPI/CPI recorded
                      </p>
                    </div>
                    <div className="flex items-center gap-2 tnum">
                      <span className="rounded-full px-3 py-1 text-xs font-bold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                        SPI {item.spi.toFixed(2)}
                      </span>
                      <span
                        className="rounded-full px-3 py-1 text-xs font-bold"
                        style={{ color: 'var(--status-safe)', backgroundColor: 'var(--status-safe-bg)' }}
                      >
                        CPI {item.cpi.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      ) : (
        <>
          {!activeResultGroup ? (
            <div className="spine-card p-8 text-center space-y-2">
              <Award className="mx-auto h-7 w-7 text-[var(--text-mute)]" />
              <div className="text-sm font-bold text-[var(--text-ink)]">
                No exam results published for {selectedSem} yet.
              </div>
            </div>
          ) : (
            <>
              <div className="spine-card p-5 sm:p-6 flex items-center justify-between gap-5 sm:gap-7">
                <div className="shrink-0">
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
                </div>

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="spine-inset p-3.5 sm:p-4 border border-[var(--border-rule)]">
                    <div className="text-xs text-[var(--text-mute)]">Obtained</div>
                    <div className="mt-1 text-xl sm:text-2xl font-bold font-display text-[var(--text-ink)] tnum">
                      <CountUp value={marksSummary.obtained} replayKey={animateKey} /> of{' '}
                      {marksSummary.total}
                    </div>
                  </div>
                  <div className="spine-inset p-3.5 sm:p-4 border border-[var(--border-rule)]">
                    <div className="text-xs text-[var(--text-mute)]">SGPA</div>
                    <div className="mt-1 text-xl sm:text-2xl font-bold font-display text-[var(--brand-spine)] tnum">
                      {selectedSemSpi}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {activeResultGroup.subjects.map((sub, i) => {
                  const pct = sub.totalMarks > 0 ? (sub.obtainedMarks / sub.totalMarks) * 100 : 0;
                  const fillScale = pct <= 0 ? 0 : Math.min(1, pct / 100);
                  return (
                    <div key={`${sub.subjectCode}-${i}`} className="spine-card p-4 sm:p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-[var(--text-ink)]">{sub.fullName}</h4>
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
                        {fillScale > 0 && (
                          <div
                            className="bar-fill h-full rounded-full"
                            style={{
                              transform: `scaleX(${fillScale})`,
                              backgroundColor: sub.isAbsent
                                ? 'var(--status-risk-fill)'
                                : 'var(--brand-spine)',
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
