'use client';

import { useState } from 'react';
import { ChevronDown, Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { computeAttendanceStats } from '@/lib/attendance-math';
import { formatPct } from '@/lib/format';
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

interface SubjectCardProps {
  subject: SubjectAttendance;
  goalPct: number;
  highlighted?: boolean;
  useFullCounts?: boolean;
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
 * - 2-decimal precision, animated goal meter, counts, concise advice, and What-If simulator
 */
export function SubjectCard({
  subject,
  goalPct,
  highlighted = false,
  useFullCounts = true,
  overallPresent = 0,
  overallTotal = 0,
  overallPortalPct = 0,
  animateKey,
  simDelta,
  onSimDelta,
}: SubjectCardProps) {
  const [simOpen, setSimOpen] = useState(false);
  const [localDelta, setLocalDelta] = useState({ p: 0, a: 0 });
  const addPresent = onSimDelta ? (simDelta?.p ?? 0) : localDelta.p;
  const addAbsent = onSimDelta ? (simDelta?.a ?? 0) : localDelta.a;

  const hasExactCounts = useFullCounts && subject.total > 0;
  const estTotal = hasExactCounts ? subject.total : 30;
  const estPresent = hasExactCounts
    ? subject.present
    : Math.round((subject.portalPct / 100) * estTotal);

  const baseStats = hasExactCounts
    ? computeAttendanceStats(subject.present, subject.total, goalPct)
    : {
        pct: subject.portalPct,
        missed: 0,
        safeToSkip: 0,
        mustAttend: 0,
        status: (subject.portalPct >= goalPct + 5
          ? 'safe'
          : subject.portalPct >= goalPct
            ? 'warning'
            : 'critical') as AttendanceStatus,
      };

  const simPresent = estPresent + addPresent;
  const simTotal = estTotal + addPresent + addAbsent;
  const simStats = computeAttendanceStats(simPresent, simTotal, goalPct);
  const isModified = addPresent > 0 || addAbsent > 0;
  const activeStats = isModified ? simStats : baseStats;
  const badge = statusMeta(activeStats.status);

  const baseOverallTotal = useFullCounts && overallTotal > 0 ? overallTotal : 450;
  const baseOverallPresent =
    useFullCounts && overallTotal > 0
      ? overallPresent
      : Math.round((overallPortalPct / 100) * baseOverallTotal);
  const simOverallPresent = baseOverallPresent + addPresent;
  const simOverallTotal = baseOverallTotal + addPresent + addAbsent;
  const simOverallPct =
    simOverallTotal > 0 ? (simOverallPresent / simOverallTotal) * 100 : overallPortalPct;

  const updateDelta = (nextP: number, nextA: number) => {
    if (!onSimDelta) {
      setLocalDelta({ p: nextP, a: nextA });
    }
    onSimDelta?.(subject.shortCode, nextP, nextA);
  };

  const adviceText = hasExactCounts
    ? activeStats.pct >= goalPct
      ? activeStats.safeToSkip > 0
        ? `Safe to Skip ${activeStats.safeToSkip}`
        : `On ${goalPct}%`
      : goalPct >= 100
        ? `${Math.max(0, simTotal - simPresent)} missed`
        : `Attend ${activeStats.mustAttend}`
    : activeStats.pct >= goalPct
      ? `Above ${goalPct}%`
      : `Below ${goalPct}%`;

  return (
    <article
      id={`subject-card-${subject.shortCode}`}
      className={`spine-card p-5 flex flex-col justify-between gap-4 ${
        highlighted ? 'ring-2 ring-[var(--brand-spine)]' : ''
      }`}
    >
      {/* Short Code Pill + Full Subject Name Header + Standing */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5 flex-1">
          <div className="flex items-start gap-2 min-w-0">
            <span className="shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-ink)] mt-0.5">
              {subject.shortCode}
            </span>
            <h4 className="text-[14px] sm:text-[15px] font-bold text-[var(--text-ink)] leading-snug line-clamp-2 min-w-0">
              {subject.fullName}
            </h4>
          </div>
          <p
            className="text-xs text-[var(--text-mute)] truncate"
            title={subject.faculty || 'Faculty pending'}
          >
            {subject.faculty || 'Faculty pending'}
            {subject.courseCode && subject.courseCode !== subject.shortCode
              ? ` · ${subject.courseCode}`
              : ''}
          </p>
        </div>

        <div className="shrink-0 text-right space-y-1">
          <div
            className="tnum font-display text-lg sm:text-xl font-extrabold leading-none"
            style={{ color: badge.color }}
          >
            {formatPct(activeStats.pct)}%
          </div>
          <span
            className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
            style={{ color: badge.color, backgroundColor: badge.bg }}
          >
            {badge.label}
          </span>
        </div>
      </div>

      {/* Meter + Counts */}
      <div className="space-y-2">
        <div className="relative h-2 w-full rounded-full bg-[var(--bg-inset)] overflow-hidden">
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[var(--text-ink)] z-10"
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

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="tnum font-semibold text-[var(--text-ink)]">
            {hasExactCounts
              ? `${simPresent}/${simTotal} Lectures`
              : `${formatPct(subject.portalPct)}%`}
          </span>
          <span className="text-[var(--text-mute)] font-medium">{adviceText}</span>
        </div>
      </div>

      {/* What-If Simulator */}
      <div>
        <button
          type="button"
          onClick={() => setSimOpen((v) => !v)}
          className="spine-control w-full min-h-[38px] px-3.5 py-1.5 flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--brand-spine)]" />
            What-if
            {isModified && (
              <span className="tnum text-[var(--brand-spine)]">
                (+{addPresent}P / +{addAbsent}A)
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${simOpen ? 'rotate-180' : ''}`}
          />
        </button>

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
                  <span className="text-xs font-semibold" style={{ color: 'var(--status-safe)' }}>
                    Attend
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      tabIndex={simOpen ? 0 : -1}
                      onClick={() => updateDelta(Math.max(0, addPresent - 1), addAbsent)}
                      aria-label="Decrease simulated attended lectures"
                      className="h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)]"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="tnum text-xs font-bold w-4 text-center">{addPresent}</span>
                    <button
                      type="button"
                      tabIndex={simOpen ? 0 : -1}
                      onClick={() => updateDelta(addPresent + 1, addAbsent)}
                      aria-label="Increase simulated attended lectures"
                      className="h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)]"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-full bg-[var(--bg-paper)] px-3 py-1.5 border border-[var(--border-rule)]">
                  <span className="text-xs font-semibold" style={{ color: 'var(--status-risk)' }}>
                    Bunk
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      tabIndex={simOpen ? 0 : -1}
                      onClick={() => updateDelta(addPresent, Math.max(0, addAbsent - 1))}
                      aria-label="Decrease simulated skipped lectures"
                      className="h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)]"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="tnum text-xs font-bold w-4 text-center">{addAbsent}</span>
                    <button
                      type="button"
                      tabIndex={simOpen ? 0 : -1}
                      onClick={() => updateDelta(addPresent, addAbsent + 1)}
                      aria-label="Increase simulated skipped lectures"
                      className="h-6 w-6 flex items-center justify-center rounded-full hover:bg-[var(--bg-inset)]"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>

              {isModified && (
                <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="tnum">
                      Subject{!hasExactCounts ? ' (est.)' : ''}:{' '}
                      <strong className="text-[var(--text-ink)]">
                        {formatPct(simStats.pct)}%
                      </strong>{' '}
                      ({simPresent}/{simTotal})
                    </span>
                    <button
                      type="button"
                      tabIndex={simOpen ? 0 : -1}
                      onClick={() => updateDelta(0, 0)}
                      className="inline-flex items-center gap-1 text-[var(--brand-spine)] font-semibold hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>
                  <div className="tnum text-[var(--text-mute)]">
                    Overall{!useFullCounts ? ' (est.)' : ''}:{' '}
                    <strong className="text-[var(--text-ink)]">
                      {formatPct(simOverallPct)}%
                    </strong>{' '}
                    ({simOverallPresent}/{simOverallTotal})
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
