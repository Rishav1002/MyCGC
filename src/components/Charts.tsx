'use client';

import { useId, useMemo, useState, type CSSProperties } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { CountUp } from '@/components/CountUp';
import { formatPct } from '@/lib/format';
import type { TrendPoint } from '@/lib/attendance-math';
import type { AttendanceStatus } from '@/types/portal';

function statusFillVar(status: AttendanceStatus): string {
  if (status === 'safe') return 'var(--status-safe-fill)';
  if (status === 'warning') return 'var(--status-warn-fill)';
  return 'var(--status-risk-fill)';
}

function statusTextVar(status: AttendanceStatus): string {
  if (status === 'safe') return 'var(--status-safe)';
  if (status === 'warning') return 'var(--status-warn)';
  return 'var(--status-risk)';
}

interface RingGaugeProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  status?: AttendanceStatus;
  label?: string;
  decimals?: number;
  animateKey?: number | string;
  showText?: boolean;
}

/**
 * Pure SVG circular progress gauge with strict-mode-safe CSS fill sweep and 2-decimal precision.
 */
export function RingGauge({
  value,
  size = 112,
  strokeWidth = 9,
  status = 'safe',
  label,
  decimals = 2,
  animateKey,
  showText = true,
}: RingGaugeProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const stroke = statusFillVar(status);
  const ringStyle = {
    '--ring-circ': `${circumference}`,
    '--ring-offset': `${offset}`,
    transition: 'stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1)',
  } as CSSProperties;

  const ringLabel = `Attendance ${formatPct(clamped, decimals)}%`;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        className="-rotate-90"
        role="img"
        aria-label={ringLabel}
      >
        <title>{ringLabel}</title>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-rule)"
          strokeWidth={strokeWidth}
        />
        <circle
          key={animateKey ? `ring-${animateKey}` : 'static'}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={animateKey ? 'animate-ring-sweep' : undefined}
          style={ringStyle}
        />
      </svg>
      {showText && (
        <div className="absolute inset-0 flex items-center justify-center text-center leading-none">
          <span
            className="tnum font-extrabold font-display"
            style={{
              fontSize:
                size >= 120
                  ? '1.42rem'
                  : size >= 104
                    ? '1.22rem'
                    : size >= 64
                      ? '0.88rem'
                      : '0.72rem',
              color: 'var(--text-ink)',
            }}
          >
            {label ?? (
              <CountUp
                value={clamped}
                decimals={decimals}
                replayKey={animateKey}
                suffix="%"
              />
            )}
          </span>
        </div>
      )}
    </div>
  );
}

export interface SubjectBarDatum {
  shortCode: string;
  fullName: string;
  type: 'Theory' | 'Lab' | 'Workshop';
  pct: number;
  present: number;
  total: number;
  status: AttendanceStatus;
}

interface SubjectBarChartProps {
  data: SubjectBarDatum[];
  goalPct: number;
  isDark?: boolean;
  animateKey?: number | string;
  onSelectSubject?: (shortCode: string) => void;
}

type BarFilter = 'all' | 'below' | 'theory' | 'lab';

/**
 * Interactive Subject-Wise Attendance Chart:
 * - Tablet/Desktop: vertical sharp rectangular bars with up-to-2-decimal numeric labels
 * - Small screens: compact horizontal ranked bars
 */
export function SubjectBarChart({
  data,
  goalPct,
  animateKey,
  onSelectSubject,
}: SubjectBarChartProps) {
  const [filter, setFilter] = useState<BarFilter>('all');
  const [activeCode, setActiveCode] = useState<string | null>(null);

  const filtered = useMemo(() => {
    let list = [...data];
    if (filter === 'below') {
      list = list.filter((d) => d.pct < goalPct);
    } else if (filter === 'theory') {
      list = list.filter((d) => d.type === 'Theory');
    } else if (filter === 'lab') {
      list = list.filter((d) => d.type === 'Lab' || d.type === 'Workshop');
    }
    return list;
  }, [data, filter, goalPct]);

  const rankedMobileList = useMemo(
    () => [...filtered].sort((a, b) => a.pct - b.pct),
    [filtered],
  );

  const height = 228;
  const pad = { top: 24, right: 16, bottom: 36, left: 38 };
  const slotMin = 46;
  const plotW = Math.max(440, filtered.length * slotMin);
  const width = pad.left + plotW + pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yTicks = [0, 25, 50, 75, 100];
  const goalY = pad.top + plotH * (1 - Math.max(0, Math.min(100, goalPct)) / 100);
  const count = Math.max(1, filtered.length);
  const slotW = plotW / count;
  const barW = Math.min(18, Math.max(11, slotW * 0.34));

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: `All (${data.length})` },
            { id: 'below', label: `Below ${goalPct}% (${data.filter((d) => d.pct < goalPct).length})` },
            { id: 'theory', label: 'Theory' },
            { id: 'lab', label: 'Lab' },
          ] as { id: BarFilter; label: string }[]
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => {
              setFilter(chip.id);
              setActiveCode(null);
            }}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors min-h-[32px] border ${
              filter === chip.id
                ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="spine-inset p-6 text-center text-xs text-[var(--text-mute)]">
          No subjects match this filter.
        </div>
      ) : (
        <>
          {/* Tablet / Desktop: Vertical sharp rectangular numeric-only bar chart */}
          <div data-no-tab-swipe className="hidden sm:block overflow-x-auto pb-1.5 glass-scrollbar">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              style={{ minWidth: `${Math.max(460, filtered.length * 44)}px` }}
              className="w-full h-auto overflow-visible select-none"
              role="img"
              aria-label={`Subject-wise attendance chart for ${filtered.length} subjects against ${goalPct}% target`}
            >
              <title>{`Subject-wise attendance chart (${filtered.length} subjects, target ${goalPct}%)`}</title>
              {yTicks.map((tick) => {
                const y = pad.top + plotH * (1 - tick / 100);
                return (
                  <g key={tick}>
                    <line
                      x1={pad.left}
                      x2={pad.left + plotW}
                      y1={y}
                      y2={y}
                      stroke="var(--border-rule)"
                      strokeWidth="1"
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-mute)"
                      fontSize="10.5"
                      className="tnum"
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={goalY}
                y2={goalY}
                stroke="var(--text-ink)"
                strokeWidth="1.4"
                strokeDasharray="4 4"
              />

              {filtered.map((d, i) => {
                const pct = Math.max(0, Math.min(100, d.pct));
                const barH = Math.max(4, (pct / 100) * plotH);
                const x = pad.left + i * slotW + (slotW - barW) / 2;
                const y = pad.top + plotH - barH;
                const isSelected = activeCode === d.shortCode;
                const fill = statusFillVar(d.status);

                return (
                  <g
                    key={d.shortCode}
                    className="cursor-pointer"
                    opacity={activeCode && !isSelected ? 0.72 : 1}
                    style={{ transition: 'opacity 160ms ease' }}
                    onMouseEnter={() => setActiveCode(d.shortCode)}
                    onClick={() => {
                      setActiveCode(d.shortCode);
                      onSelectSubject?.(d.shortCode);
                    }}
                  >
                    <rect
                      x={pad.left + i * slotW}
                      y={pad.top - 12}
                      width={slotW}
                      height={plotH + pad.bottom + 12}
                      fill="transparent"
                    />

                    <rect
                      x={x}
                      y={pad.top}
                      width={barW}
                      height={plotH}
                      rx={3}
                      fill="var(--bg-inset)"
                    />

                    <rect
                      key={animateKey ? `bar-${d.shortCode}-${animateKey}` : d.shortCode}
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill={fill}
                      className={animateKey ? 'animate-bar-y' : undefined}
                    />

                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fill="var(--text-ink)"
                      fontSize="9.5"
                      fontWeight={isSelected ? '700' : '600'}
                      className="tnum"
                    >
                      {formatPct(pct)}
                    </text>

                    <text
                      x={x + barW / 2}
                      y={height - 14}
                      textAnchor="middle"
                      fill={isSelected ? 'var(--text-ink)' : 'var(--text-mute)'}
                      fontSize="10.5"
                      fontWeight={isSelected ? '700' : '600'}
                    >
                      {d.shortCode.slice(0, 6)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Mobile (< 640px): Horizontal ranked progress bars */}
          <div className="sm:hidden space-y-2 max-h-[320px] overflow-y-auto pr-1 glass-scrollbar">
            {rankedMobileList.map((d) => {
              const isSelected = activeCode === d.shortCode;
              const fill = statusFillVar(d.status);
              const textColor = statusTextVar(d.status);
              return (
                <button
                  key={d.shortCode}
                  type="button"
                  onClick={() => {
                    setActiveCode(d.shortCode);
                    onSelectSubject?.(d.shortCode);
                  }}
                  className={`w-full text-left spine-inset px-3 py-2 border transition-colors ${
                    isSelected
                      ? 'border-[var(--border-strong)]'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="font-bold text-[var(--text-ink)] shrink-0">
                      {d.shortCode}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 tnum">
                      {d.total > 0 && (
                        <span className="text-[11px] text-[var(--text-mute)]">
                          {d.present}/{d.total}
                        </span>
                      )}
                      <span className="font-bold" style={{ color: textColor }}>
                        {formatPct(d.pct)}%
                      </span>
                    </div>
                  </div>
                  <div className="relative h-2 w-full rounded-full bg-[var(--bg-paper)] overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[var(--text-ink)] z-10"
                      style={{ left: `${Math.min(99.5, Math.max(1, goalPct))}%` }}
                    />
                    <div
                      className="bar-fill h-full rounded-full"
                      style={{
                        transform: `scaleX(${Math.max(0.02, Math.min(1, d.pct / 100))})`,
                        backgroundColor: fill,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

interface TrendAreaChartProps {
  points: TrendPoint[];
  goalPct: number;
  isDark?: boolean;
  animateKey?: number | string;
  title?: string;
}

/**
 * Trend line rendered in primary ink with date-range slicer, scrubbing, and replay climb.
 */
export function TrendAreaChart({
  points,
  goalPct,
  isDark = false,
  animateKey,
  title = 'Attendance Progress',
}: TrendAreaChartProps) {
  const gradUid = useId().replace(/:/g, '');
  const areaGradId = `${gradUid}-trend-area`;
  const [range, setRange] = useState<'all' | '14' | '7'>('all');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sliced = useMemo(() => {
    if (range === '7') return points.slice(-7);
    if (range === '14') return points.slice(-14);
    return points;
  }, [points, range]);

  const width = 560;
  const height = 205;
  const pad = { top: 20, right: 18, bottom: 32, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minY = useMemo(() => {
    if (sliced.length === 0) return 0;
    const low = Math.min(...sliced.map((p) => p.pct), goalPct);
    return Math.max(0, Math.floor((low - 8) / 10) * 10);
  }, [sliced, goalPct]);

  const maxY = 100;
  const spanY = Math.max(10, maxY - minY);

  const coords = useMemo(() => {
    if (sliced.length === 0) return [];
    return sliced.map((pt, i) => {
      const x =
        sliced.length === 1
          ? pad.left + plotW / 2
          : pad.left + (i / (sliced.length - 1)) * plotW;
      const clampedPct = Math.max(minY, Math.min(maxY, pt.pct));
      const y = pad.top + plotH * (1 - (clampedPct - minY) / spanY);
      return { x, y, pt };
    });
  }, [sliced, minY, spanY, pad.left, pad.top, plotW, plotH]);

  const linePath = useMemo(() => {
    if (coords.length === 0) return '';
    if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
    let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i];
      const p1 = coords[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      line += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return line;
  }, [coords]);

  if (points.length === 0) {
    return (
      <div className="w-full space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-ink)] truncate">{title}</h3>
            <span className="tnum rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-mute)] shrink-0">
              0d
            </span>
          </div>
        </div>
        <div className="flex h-[180px] items-center justify-center text-xs text-[var(--text-mute)]">
          No attendance history yet.
        </div>
      </div>
    );
  }

  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

  const safeIdx =
    hoverIdx !== null && hoverIdx < coords.length ? hoverIdx : coords.length - 1;
  const active = coords[safeIdx];
  const delta = active && sliced.length >= 2 ? active.pt.pct - sliced[0].pct : 0;
  const goalY =
    pad.top + plotH * (1 - (Math.max(minY, Math.min(100, goalPct)) - minY) / spanY);
  const yTicks = [minY, Math.round((minY + 100) / 2), 100];
  const labelStep = Math.max(1, Math.ceil(coords.length / 5));

  const scrubAtClientX = (clientX: number, svg: SVGSVGElement | null) => {
    if (!svg || coords.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const rel = Math.max(0, Math.min(1, (svgX - pad.left) / Math.max(1, plotW)));
    const idx = Math.round(rel * (coords.length - 1));
    setHoverIdx(Math.max(0, Math.min(coords.length - 1, idx)));
  };

  return (
    <div className="w-full space-y-2.5">
      {/* Row 1: Fixed Card Title + Day Count Pill & Pinned Slicer Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-sm font-bold text-[var(--text-ink)] truncate">{title}</h3>
          <span className="tnum rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-mute)] shrink-0">
            {points.length}d
          </span>
        </div>

        <div className="spine-segment shrink-0">
          {(
            [
              { id: 'all', label: 'All' },
              { id: '14', label: '14d' },
              { id: '7', label: '7d' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setRange(opt.id);
                setHoverIdx(null);
              }}
              className={`spine-seg-btn !py-1 !px-2.5 !text-xs ${
                range === opt.id ? 'active' : ''
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 2: Dedicated Single-Line Scrub Readout (zero header wrap/shift) */}
      <div
        data-no-tab-swipe
        className="min-h-[32px] flex items-center gap-2 text-xs tnum whitespace-nowrap overflow-x-auto no-scrollbar"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-mute)] shrink-0" />
        <span className="font-medium text-[var(--text-secondary)] shrink-0">{active?.pt.label}</span>
        <span className="font-bold text-[var(--text-ink)] shrink-0">
          {active ? `${formatPct(active.pt.pct)}%` : '0%'}
        </span>
        <span className="text-[var(--text-mute)] shrink-0">
          ({active?.pt.present}/{active?.pt.total})
        </span>
        {sliced.length >= 2 && (
          <span
            className="shrink-0 rounded-[20px] px-2 py-0.5 text-[11px] font-semibold"
            style={{
              color: delta >= 0 ? 'var(--status-safe)' : 'var(--status-risk)',
              backgroundColor: delta >= 0 ? 'var(--status-safe-bg)' : 'var(--status-risk-bg)',
            }}
          >
            {delta >= 0 ? '+' : ''}
            {formatPct(delta)}%
          </span>
        )}
      </div>

      <svg
        data-no-tab-swipe
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none touch-pan-y"
        role="img"
        aria-label={`${title} trend over ${sliced.length} days, currently ${active ? formatPct(active.pt.pct) : 0}% against ${goalPct}% target`}
        onMouseLeave={() => setHoverIdx(null)}
        onTouchStart={(e) => {
          if (e.touches[0]) scrubAtClientX(e.touches[0].clientX, e.currentTarget);
        }}
        onTouchMove={(e) => {
          if (e.touches[0]) scrubAtClientX(e.touches[0].clientX, e.currentTarget);
        }}
      >
        <title>{`${title} (${sliced.length} days, current ${active ? formatPct(active.pt.pct) : 0}%)`}</title>
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F08A38" stopOpacity={isDark ? 0.38 : 0.34} />
            <stop offset="55%" stopColor="#F08A38" stopOpacity={0.14} />
            <stop offset="100%" stopColor="#F08A38" stopOpacity={isDark ? 0.01 : 0.02} />
          </linearGradient>
        </defs>

        {yTicks.map((t) => {
          const y = pad.top + plotH * (1 - (t - minY) / spanY);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--border-rule)"
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="var(--text-mute)"
                fontSize="10.5"
                className="tnum"
              >
                {t}%
              </text>
            </g>
          );
        })}

        {areaPath && (
          <path
            key={`area-${range}-${animateKey ?? 'static'}`}
            d={areaPath}
            fill={`url(#${areaGradId})`}
            className={animateKey ? 'animate-area-fade' : undefined}
          />
        )}

        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={goalY}
          y2={goalY}
          stroke="var(--status-safe-fill)"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />

        <path
          key={`line-${range}-${animateKey ?? 'static'}`}
          d={linePath}
          pathLength={1}
          strokeDasharray={animateKey ? 1 : undefined}
          className={animateKey ? 'animate-trend-draw' : undefined}
          fill="none"
          stroke={isDark ? '#F08A38' : '#E67E22'}
          strokeOpacity={1}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {active && (
          <line
            x1={active.x}
            x2={active.x}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="var(--border-strong)"
            strokeDasharray="3 3"
          />
        )}

        {coords.map((c, i) => {
          const isSelected = active === c;
          const showLabel = i % labelStep === 0 || i === coords.length - 1;
          return (
            <g key={c.pt.dateIso}>
              <rect
                x={c.x - Math.max(12, plotW / Math.max(1, coords.length) / 2)}
                y={pad.top}
                width={Math.max(24, plotW / Math.max(1, coords.length))}
                height={plotH + pad.bottom}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
                onClick={() => setHoverIdx(i)}
              />
              {isSelected && (
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={4.5}
                  fill={isDark ? '#F08A38' : '#E67E22'}
                  stroke="var(--bg-paper-solid)"
                  strokeWidth="2"
                />
              )}
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 10}
                  textAnchor="middle"
                  fill="var(--text-mute)"
                  fontSize="10"
                  className="tnum"
                >
                  {c.pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
