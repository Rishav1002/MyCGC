'use client';

import { useState } from 'react';
import { ChevronDown, Minus, Plus, SlidersHorizontal, User } from 'lucide-react';
import {
  computeAttendanceStats,
  formatFacultyDisplayName,
  isFullFacultyName,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import { formatPct, toTitleCase } from '@/lib/format';
import type { AttendanceStatus, SubjectAttendance } from '@/types/portal';

function statusMeta(status: AttendanceStatus): {
  label: string;
  color: string;
  fill: string;
  bg: string;
} {
  if (status === 'safe') {
    return {
      label: 'Safe',
      color: 'var(--status-safe)',
      fill: 'var(--status-safe-fill)',
      bg: 'var(--status-safe-bg)',
    };
  }
  if (status === 'warning') {
    return {
      label: 'Edge',
      color: 'var(--status-warn)',
      fill: 'var(--status-warn-fill)',
      bg: 'var(--status-warn-bg)',
    };
  }
  return {
    label: 'Risk',
    color: 'var(--status-risk)',
    fill: 'var(--status-risk-fill)',
    bg: 'var(--status-risk-bg)',
  };
}

function deltaColor(delta: number): string {
  if (delta > 0.005) return 'var(--status-safe)';
  if (delta < -0.005) return 'var(--status-risk)';
  return 'var(--text-mute)';
}

function formatSignedDelta(delta: number): string {
  if (Math.abs(delta) <= 0.005) return '0%';
  return `${delta > 0 ? '+' : ''}${formatPct(delta)}%`;
}

interface SubjectCardProps {
  subject: SubjectAttendance;
  goalPct: number;
  highlighted?: boolean;
  useFullCounts?: boolean;
  preferPortalPct?: boolean;
  hideWhatIf?: boolean;
  facultyBySubject?: Record<string, string>;
  overallPresent?: number;
  overallTotal?: number;
  overallPortalPct?: number;
  animateKey?: number | string;
  simDelta?: { p: number; a: number };
  onSimDelta?: (shortCode: string, addPresent: number, addAbsent: number) => void;
}

/**
 * Neutral 26px Squircle Subject Card:
 * - No per-subject color coding; full subject name leads the card
 * - Live mode: S2 Before -> After strip + header Reset inside What-If
 * - ERP mode (`hideWhatIf`): pure ERP stats, lecture counts, zero simulation bleed-through
 */
export function SubjectCard({
  subject,
  goalPct,
  highlighted = false,
  useFullCounts = true,
  preferPortalPct = false,
  hideWhatIf = false,
  facultyBySubject,
  overallPresent = 0,
  overallTotal = 0,
  overallPortalPct = 0,
  simDelta,
  onSimDelta,
}: SubjectCardProps) {
  const [simOpen, setSimOpen] = useState(false);
  const [localDelta, setLocalDelta] = useState({ p: 0, a: 0 });
  const rawAddPresent = onSimDelta ? (simDelta?.p ?? 0) : localDelta.p;
  const rawAddAbsent = onSimDelta ? (simDelta?.a ?? 0) : localDelta.a;
  const addPresent = hideWhatIf ? 0 : rawAddPresent;
  const addAbsent = hideWhatIf ? 0 : rawAddAbsent;

  const hasExactCounts = useFullCounts && subject.total > 0;
  const estTotal = hasExactCounts ? subject.total : 30;
  const estPresent = hasExactCounts
    ? subject.present
    : Math.round((subject.portalPct / 100) * estTotal);

  const portalStatus: AttendanceStatus =
    subject.portalPct >= goalPct + 5
      ? 'safe'
      : subject.portalPct >= goalPct
        ? 'warning'
        : 'critical';

  const baseStats =
    hasExactCounts && !preferPortalPct
      ? computeAttendanceStats(subject.present, subject.total, goalPct)
      : {
          ...(hasExactCounts
            ? computeAttendanceStats(subject.present, subject.total, goalPct)
            : { missed: 0, safeToSkip: 0, mustAttend: 0 }),
          pct: subject.portalPct,
          status: portalStatus,
        };

  const simPresent = estPresent + addPresent;
  const simTotal = estTotal + addPresent + addAbsent;
  const simStats = computeAttendanceStats(simPresent, simTotal, goalPct);
  const isModified = !hideWhatIf && (addPresent > 0 || addAbsent > 0);
  const activeStats = isModified ? simStats : baseStats;
  const badge = statusMeta(activeStats.status);

  // Use real overall counts whenever overallTotal > 0; never divide against a fake 0/450 baseline
  const hasOverallBaseline = overallTotal > 0 || overallPortalPct > 0;
  const baseOverallTotal =
    overallTotal > 0 ? overallTotal : overallPortalPct > 0 ? 450 : 0;
  const baseOverallPresent =
    overallTotal > 0
      ? overallPresent
      : overallPortalPct > 0
        ? Math.round((overallPortalPct / 100) * 450)
        : 0;
  const baseOverallPct =
    overallTotal > 0 ? (overallPresent / overallTotal) * 100 : overallPortalPct;
  const simOverallPresent = baseOverallPresent + addPresent;
  const simOverallTotal = baseOverallTotal + addPresent + addAbsent;
  const simOverallPct =
    hasOverallBaseline && simOverallTotal > 0
      ? (simOverallPresent / simOverallTotal) * 100
      : baseOverallPct;

  const subjectDeltaPct = simStats.pct - baseStats.pct;
  const overallDeltaPct = simOverallPct - baseOverallPct;

  const updateDelta = (nextP: number, nextA: number) => {
    if (!onSimDelta) {
      setLocalDelta({ p: nextP, a: nextA });
    }
    onSimDelta?.(subject.shortCode, nextP, nextA);
  };

  // Bottom-left progress-bar label: always lecture counts (never duplicate % or Goal 75%)
  const hasVisibleCounts = isModified || subject.total > 0;
  const leftCountLabel = isModified
    ? `${simPresent}/${simTotal} Lectures`
    : subject.total > 0
      ? `${subject.present}/${subject.total} Lectures`
      : '0/0 Lectures';

  const useExactAdvice =
    !hideWhatIf && !preferPortalPct && (hasExactCounts || isModified);
  const adviceText = useExactAdvice
    ? activeStats.pct >= goalPct
      ? activeStats.safeToSkip > 0
        ? `Safe to Skip ${activeStats.safeToSkip}`
        : `On ${goalPct}%`
      : goalPct >= 100
        ? `${Math.max(0, simTotal - simPresent)} missed`
        : `Attend next ${activeStats.mustAttend}`
    : activeStats.pct >= goalPct
      ? `Above ${goalPct}%`
      : `Below ${goalPct}%`;

  const displayTitle =
    subject.fullName.trim().toUpperCase() === subject.shortCode.trim().toUpperCase()
      ? subject.fullName.trim()
      : toTitleCase(subject.fullName);

  const rawDirectFac = sanitizeFacultyName(subject.faculty);
  const mapFac = sanitizeFacultyName(
    facultyBySubject?.[subject.courseCode?.trim().toUpperCase() || ''] ||
      facultyBySubject?.[subject.shortCode.trim().toUpperCase()] ||
      '',
  );
  const facultyLabel =
    mapFac && isFullFacultyName(mapFac) && !isFullFacultyName(rawDirectFac)
      ? formatFacultyDisplayName(mapFac)
      : rawDirectFac || (mapFac ? formatFacultyDisplayName(mapFac) : '');

  return (
    <article
      id={`subject-card-${subject.shortCode}`}
      className={`spine-card h-full flex flex-col justify-between gap-3.5 !rounded-[24px] p-5 ${
        highlighted ? 'ring-2 ring-[var(--brand-spine)]' : ''
      }`}
    >
      {/* Top Meta Row + Full Subject Name + Large Percentage + Full Faculty */}
      <div className="space-y-2.5">
        {/* Row 1: Top Meta Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-ink)]">
              {subject.shortCode}
            </span>
            {subject.courseCode && subject.courseCode !== subject.shortCode && (
              <span className="text-[11px] text-[var(--text-mute)] tnum truncate">
                {subject.courseCode}
              </span>
            )}
          </div>

          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
            style={{ color: badge.color, backgroundColor: badge.bg }}
          >
            {badge.label}
          </span>
        </div>

        {/* Row 2: Unclipped Full Subject Name + Large Percentage */}
        <div className="flex items-start justify-between gap-3">
          <h4 className="font-display text-[15px] font-bold leading-snug text-[var(--text-ink)] min-w-0">
            {displayTitle}
          </h4>
          <div
            className="font-display text-[20px] font-extrabold leading-none tnum shrink-0 pt-0.5"
            style={{ color: badge.color }}
          >
            {formatPct(activeStats.pct)}%
          </div>
        </div>

        {/* Row 3: Faculty Name (omitted cleanly when unavailable) */}
        {facultyLabel && (
          <div
            className="flex items-center gap-1.5 text-[12px] text-[var(--text-mute)] min-w-0"
            title={facultyLabel}
          >
            <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{facultyLabel}</span>
          </div>
        )}
      </div>

      {/* Row 4: Progress Meter, Stats & optional What-if (hidden in ERP mode) */}
      <div className="space-y-3">
        <div className="space-y-2">
          <div className="relative h-2 w-full rounded-full bg-[var(--bg-inset)] overflow-hidden">
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-[var(--text-ink)] z-10"
              style={{ left: `${Math.min(99.5, Math.max(1, goalPct))}%` }}
            />
            <div
              className="bar-fill h-full rounded-full"
              style={{
                transform: `scaleX(${Math.max(0.02, Math.min(1, activeStats.pct / 100))})`,
                backgroundColor: badge.fill,
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[12px] tnum">
            <span
              className={
                hasVisibleCounts
                  ? 'font-semibold text-[var(--text-ink)]'
                  : 'font-medium text-[var(--text-mute)]'
              }
            >
              {leftCountLabel}
            </span>
            <span className="text-[var(--text-mute)] font-medium">{adviceText}</span>
          </div>
        </div>

        {/* What-If Simulator (Live mode only) */}
        {!hideWhatIf && (
          <div>
            <div className="spine-control w-full min-h-[38px] px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-secondary)]">
              <button
                type="button"
                aria-expanded={simOpen}
                onClick={() => setSimOpen((v) => !v)}
                className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-left cursor-pointer"
              >
                <SlidersHorizontal
                  className="h-3.5 w-3.5 shrink-0 text-[var(--brand-text)]"
                  aria-hidden="true"
                />
                <span>What-if</span>
                {isModified && (
                  <span className="tnum text-[var(--brand-text)]">
                    (+{addPresent}P / +{addAbsent}A)
                  </span>
                )}
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {isModified && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateDelta(0, 0);
                    }}
                    className="text-[11px] font-bold text-[var(--brand-text)] hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={simOpen}
                  aria-label={
                    simOpen ? 'Collapse What-if simulator' : 'Expand What-if simulator'
                  }
                  onClick={() => setSimOpen((v) => !v)}
                  className="relative flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-ink)] cursor-pointer before:content-[''] before:absolute before:-inset-1.5"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${simOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            {/* CSS Grid What-If Accordion (0fr -> 1fr) */}
            <div
              className="grid"
              style={{
                gridTemplateRows: simOpen ? '1fr' : '0fr',
                transition: 'grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div className="overflow-hidden">
                <div
                  className="spine-inset mt-2 p-3 border border-[var(--border-rule)] space-y-2.5 transition-opacity duration-200"
                  style={{ opacity: simOpen ? 1 : 0 }}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center justify-between rounded-full bg-[var(--bg-paper)] px-3 py-1.5 border border-[var(--border-rule)]">
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--status-safe)' }}
                      >
                        Attend
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          tabIndex={simOpen ? 0 : -1}
                          onClick={() => updateDelta(Math.max(0, addPresent - 1), addAbsent)}
                          aria-label="Decrease simulated attended lectures"
                          className="relative h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)] before:content-[''] before:absolute before:-inset-1.5 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="tnum text-xs font-bold w-4 text-center">
                          {addPresent}
                        </span>
                        <button
                          type="button"
                          tabIndex={simOpen ? 0 : -1}
                          onClick={() => updateDelta(addPresent + 1, addAbsent)}
                          aria-label="Increase simulated attended lectures"
                          className="relative h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)] before:content-[''] before:absolute before:-inset-1.5 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-full bg-[var(--bg-paper)] px-3 py-1.5 border border-[var(--border-rule)]">
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--status-risk)' }}
                      >
                        Bunk
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          tabIndex={simOpen ? 0 : -1}
                          onClick={() => updateDelta(addPresent, Math.max(0, addAbsent - 1))}
                          aria-label="Decrease simulated skipped lectures"
                          className="relative h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)] before:content-[''] before:absolute before:-inset-1.5 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="tnum text-xs font-bold w-4 text-center">
                          {addAbsent}
                        </span>
                        <button
                          type="button"
                          tabIndex={simOpen ? 0 : -1}
                          onClick={() => updateDelta(addPresent, addAbsent + 1)}
                          aria-label="Increase simulated skipped lectures"
                          className="relative h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)] before:content-[''] before:absolute before:-inset-1.5 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* S2 Before -> After Strip */}
                  {isModified && (
                    <div className="rounded-[14px] bg-[var(--bg-paper)] border border-[var(--border-rule)] divide-y divide-[var(--border-subtle)] text-xs tnum">
                      <div className="px-3 py-2 flex items-center justify-between gap-2">
                        <span className="text-[var(--text-mute)] font-medium">
                          Subject{!hasExactCounts ? ' (est.)' : ''}
                        </span>
                        <span className="whitespace-nowrap">
                          <span className="text-[var(--text-mute)]">
                            {formatPct(baseStats.pct)}%
                          </span>
                          <span className="mx-1 text-[var(--text-mute)]">→</span>
                          <span className="font-bold text-[var(--text-ink)]">
                            {formatPct(simStats.pct)}%
                          </span>{' '}
                          <span
                            className="font-bold"
                            style={{ color: deltaColor(subjectDeltaPct) }}
                          >
                            ({formatSignedDelta(subjectDeltaPct)})
                          </span>
                        </span>
                      </div>

                      {hasOverallBaseline && (
                        <div className="px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-[var(--text-mute)] font-medium">
                            Overall{overallTotal === 0 ? ' (est.)' : ''}
                          </span>
                          <span className="whitespace-nowrap">
                            <span className="text-[var(--text-mute)]">
                              {formatPct(baseOverallPct)}%
                            </span>
                            <span className="mx-1 text-[var(--text-mute)]">→</span>
                            <span className="font-bold text-[var(--text-ink)]">
                              {formatPct(simOverallPct)}%
                            </span>{' '}
                            <span
                              className="font-bold"
                              style={{ color: deltaColor(overallDeltaPct) }}
                            >
                              ({formatSignedDelta(overallDeltaPct)})
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
