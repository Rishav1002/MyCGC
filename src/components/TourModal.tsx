'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  CreditCard,
  Info,
  Lock,
  LogOut,
  Megaphone,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { deriveSubjectsAndTrend } from '@/lib/attendance-math';
import { createDemoSnapshot } from '@/lib/demo-data';
import { MyCgcLogo } from '@/components/Logo';

interface TourModalProps {
  open: boolean;
  onClose: () => void;
}

interface TourStepDef {
  id: 'attendance' | 'whatif' | 'privacy' | 'log' | 'progress' | 'portal-data';
  title: string;
  caption: string;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: 'attendance',
    title: 'Live Attendance',
    caption: 'Exact ERP attendance with skip & attend counts.',
  },
  {
    id: 'whatif',
    title: 'What If',
    caption:
      'Test Skipping or Attending per Subject and see the Subject-Wise and Total Attendance update Live.',
  },
  {
    id: 'privacy',
    title: 'Your Data Stays Yours',
    caption: 'No password database. Log out clears your device.',
  },
  {
    id: 'log',
    title: 'Date-Wise Log',
    caption: 'Pick any date on the calendar in the Log tab to check that day’s attendance.',
  },
  {
    id: 'progress',
    title: 'Attendance Progress',
    caption: 'Slide across the curve to inspect skipped lectures and daily drops.',
  },
  {
    id: 'portal-data',
    title: 'All Your ERP Data in One Place',
    caption: 'A clean read-only companion to the CGC University, Mohali ERP Portal.',
  },
];

const ERP_MODULES = [
  { label: 'Results', icon: Award },
  { label: 'Notes', icon: BookOpen },
  { label: 'Fees', icon: CreditCard },
  { label: 'Notices', icon: Megaphone },
  { label: 'Assignments', icon: ClipboardCheck },
  { label: 'Exams', icon: Calendar },
];

function statusMeta(pct: number) {
  if (pct >= 80) {
    return {
      label: 'Safe',
      fill: 'var(--status-safe-fill)',
      text: 'var(--status-safe)',
      bg: 'var(--status-safe-bg)',
    };
  }
  if (pct >= 75) {
    return {
      label: 'Edge',
      fill: 'var(--status-warn-fill)',
      text: 'var(--status-warn)',
      bg: 'var(--status-warn-bg)',
    };
  }
  return {
    label: 'Risk',
    fill: 'var(--status-risk-fill)',
    text: 'var(--status-risk)',
    bg: 'var(--status-risk-bg)',
  };
}

function adviceText(present: number, total: number): string {
  const pct = total > 0 ? (present / total) * 100 : 100;
  if (pct >= 75) {
    const skip = Math.floor(present / 0.75 - total);
    return skip > 0 ? `Safe to Skip ${skip}` : 'On 75%';
  }
  const need = Math.ceil((0.75 * total - present) / 0.25);
  return `Attend ${need}`;
}

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length < 2) return '';
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function shortDateLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function TourModal({ open, onClose }: TourModalProps) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const [attSource, setAttSource] = useState<'live' | 'erp'>('live');
  const [progRange, setProgRange] = useState<'All' | '14d' | '7d'>('All');
  const [scrubIdx, setScrubIdx] = useState(2);
  const [tourLogIdx, setTourLogIdx] = useState(0);
  const [chartReplayKey, setChartReplayKey] = useState(0);
  const [sims, setSims] = useState<Record<string, { p: number; a: number }>>({});

  const scrubRef = useRef<HTMLDivElement | null>(null);

  // Share the exact same demo dataset used by "Try Live Demo" (zero duplicate fixtures)
  const sharedDemo = useMemo(() => {
    if (!open) return null;
    const snap = createDemoSnapshot();
    const derived = deriveSubjectsAndTrend(snap);
    const baseSubjects = derived.subjects.slice(0, 2);
    const erpPresent = Math.max(0, derived.overallPresent - snap.todayLectures.filter((l) => l.status === 'Present').length);
    const erpTotal = Math.max(1, derived.overallTotal - snap.todayLectures.length);
    return {
      snap,
      ...derived,
      baseSubjects,
      erpPresent,
      erpTotal,
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setDir('next');
    setChartReplayKey((k) => k + 1);
    if (sharedDemo?.baseSubjects.length) {
      const init: Record<string, { p: number; a: number }> = {};
      sharedDemo.baseSubjects.forEach((s, idx) => {
        init[s.shortCode] = idx === 0 ? { p: 0, a: 1 } : { p: 1, a: 0 };
      });
      setSims(init);
    }
  }, [open, sharedDemo]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        setStep((prev) => {
          if (prev >= TOUR_STEPS.length - 1) return prev;
          setDir('next');
          return prev + 1;
        });
      } else if (e.key === 'ArrowLeft') {
        setStep((prev) => {
          if (prev <= 0) return prev;
          setDir('prev');
          return prev - 1;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const demoLogDays = useMemo(() => {
    const logs = sharedDemo?.snap.dateLogs ?? {};
    const valid = Object.keys(logs)
      .filter((iso) => (logs[iso]?.length ?? 0) > 0)
      .sort()
      .reverse()
      .slice(0, 4);
    return valid.map((iso) => {
      const d = new Date(`${iso}T12:00:00`);
      const dayShort = Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleDateString('en-US', { weekday: 'short' });
      const dateNum = Number.isNaN(d.getTime())
        ? iso.slice(-2)
        : String(d.getDate()).padStart(2, '0');
      const monthShort = Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleDateString('en-GB', { month: 'short' });
      return {
        iso,
        dayShort,
        dateNum,
        monthShort,
        label: `${dayShort} · ${dateNum} ${monthShort}`,
        entries: (logs[iso] ?? []).slice(0, 3),
      };
    });
  }, [sharedDemo]);

  const progressCoords = useMemo(() => {
    const rawTrend = sharedDemo?.trend ?? [];
    const dateLogs = sharedDemo?.snap.dateLogs ?? {};
    const sliceCount = progRange === '7d' ? 6 : progRange === '14d' ? 10 : Math.min(12, rawTrend.length);
    const sampled = rawTrend.length > sliceCount
      ? progRange === 'All'
        ? rawTrend.filter((_, i) => i % Math.max(1, Math.floor(rawTrend.length / 8)) === 0 || i === rawTrend.length - 1).slice(-8)
        : rawTrend.slice(-sliceCount)
      : rawTrend;

    const source = sampled.length >= 2 ? sampled : [
      { dateIso: '2026-09-02', label: '02/09', pct: 92.0, present: 23, total: 25 },
      { dateIso: '2026-09-16', label: '16/09', pct: 84.9, present: 79, total: 93 },
      { dateIso: '2026-10-15', label: '15/10', pct: 88.4, present: 122, total: 138 },
    ];

    const pts = source.map((pt, idx, arr) => {
      const safePct = Number.isFinite(pt.pct) ? pt.pct : 0;
      const prevRaw = idx > 0 ? arr[idx - 1].pct : safePct;
      const prevPct = Number.isFinite(prevRaw) ? prevRaw : safePct;
      const diff = safePct - prevPct;
      const dayEntries = dateLogs[pt.dateIso] ?? [];
      const skipped = dayEntries.filter((e) => e.status === 'Absent').length;
      return {
        date: shortDateLabel(pt.dateIso),
        pct: safePct,
        frac: `${pt.present ?? 0}/${pt.total ?? 0}`,
        delta: `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%`,
        skipped,
      };
    });

    const xStart = 32;
    const xEnd = 380;
    const yTop = 14;
    const yBottom = 104;
    return pts.map((p, idx) => {
      const clamped = Math.max(65, Math.min(100, p.pct));
      const y = yBottom - ((clamped - 65) / 35) * (yBottom - yTop);
      return {
        ...p,
        x: xStart + (idx / Math.max(1, pts.length - 1)) * (xEnd - xStart),
        y,
      };
    });
  }, [sharedDemo, progRange]);

  if (!open || !sharedDemo) return null;

  const current = TOUR_STEPS[step];
  const isFirst = step === 0;
  const isLast = step === TOUR_STEPS.length - 1;

  const goTo = (nextIdx: number) => {
    if (nextIdx === step) return;
    setDir(nextIdx > step ? 'next' : 'prev');
    setStep(nextIdx);
    if (TOUR_STEPS[nextIdx]?.id === 'progress') {
      setChartReplayKey((k) => k + 1);
    }
  };

  const handleNav = (delta: -1 | 1) => {
    if (delta < 0 && isFirst) return;
    if (delta > 0 && isLast) {
      onClose();
      return;
    }
    goTo(Math.max(0, Math.min(TOUR_STEPS.length - 1, step + delta)));
  };

  const updateScrubFromX = (clientX: number) => {
    const area = scrubRef.current;
    if (!area) return;
    const rect = area.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.round(rel * (progressCoords.length - 1));
    setScrubIdx(idx);
  };

  // Live vs ERP Attendance stats derived from shared demo snapshot
  const livePresent = sharedDemo.overallPresent;
  const liveTotal = Math.max(1, sharedDemo.overallTotal);
  const livePct = (livePresent / liveTotal) * 100;
  const liveSkip = Math.max(0, Math.floor(livePresent / 0.75 - liveTotal));

  const erpPresent = sharedDemo.erpPresent;
  const erpTotal = Math.max(1, sharedDemo.erpTotal);
  const erpPct = (erpPresent / erpTotal) * 100;
  const erpSkip = Math.max(0, Math.floor(erpPresent / 0.75 - erpTotal));

  const attData =
    attSource === 'live'
      ? {
          pct: `${livePct.toFixed(2)}%`,
          w: `${Math.min(100, livePct).toFixed(2)}%`,
          attended: livePresent,
          missed: Math.max(0, liveTotal - livePresent),
          held: liveTotal,
          skip: liveSkip,
          note: "Includes today's marked classes",
        }
      : {
          pct: `${erpPct.toFixed(2)}%`,
          w: `${Math.min(100, erpPct).toFixed(2)}%`,
          attended: erpPresent,
          missed: Math.max(0, erpTotal - erpPresent),
          held: erpTotal,
          skip: erpSkip,
          note: 'Official ERP total (till yesterday)',
        };

  // What-If live math using shared demo totals
  let addP = 0;
  let addA = 0;
  Object.values(sims).forEach((v) => {
    addP += v.p;
    addA += v.a;
  });
  const basePct = livePct;
  const simP = livePresent + addP;
  const simT = liveTotal + addP + addA;
  const simPct = (simP / simT) * 100;
  const delta = simPct - basePct;
  const isPos = delta >= 0;

  // Progress curve derived values
  const safeScrub = Math.min(scrubIdx, Math.max(0, progressCoords.length - 1));
  const activePt = progressCoords[safeScrub];
  const curveD = buildSmoothPath(progressCoords);
  const areaD = `${curveD} L ${progressCoords[progressCoords.length - 1].x.toFixed(1)} 104 L ${progressCoords[0].x.toFixed(1)} 104 Z`;
  const y75 = 104 - ((75 - 65) / 35) * (104 - 14);
  const isDrop = activePt.delta.startsWith('-');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="My CGC Guided Tour"
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tour-modal-pop glass-popover w-full max-w-[540px] h-[510px] sm:h-[470px] max-h-[90dvh] p-5 sm:p-6 flex flex-col justify-between">
        {/* Brand Top Bar */}
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[var(--border-rule)] shrink-0">
          <div className="flex items-center gap-2.5">
            <MyCgcLogo size={28} />
            <span className="font-display text-sm font-extrabold text-[var(--text-ink)]">
              My <span className="font-semibold opacity-75">CGC</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="w-8 h-8 rounded-full spine-inset border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Animated Step Content (heading pinned under divider, content centered in middle/between) */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-1.5 pt-3.5 pb-2 flex flex-col glass-scrollbar">
          <div
            key={current.id}
            className={`flex-1 flex flex-col ${dir === 'prev' ? 'tour-step-prev' : 'tour-step-next'}`}
          >
            <div className="space-y-1 shrink-0">
              <h3 className="font-display text-lg font-bold leading-tight text-[var(--text-ink)]">
                {current.title}
              </h3>
              <p className="text-xs text-[var(--text-mute)] leading-snug">{current.caption}</p>
            </div>

            <div
              className={`flex-1 flex flex-col ${
                current.id === 'portal-data' ? 'justify-between pt-3' : 'justify-center py-2'
              }`}
            >
              {/* STEP 1: Live Attendance */}
              {current.id === 'attendance' && (
                <div className="spine-inset border border-[var(--border-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2 tnum">
                      <span
                        className="font-display text-2xl font-extrabold"
                        style={{ color: 'var(--status-safe)' }}
                      >
                        {attData.pct}
                      </span>
                      <span className="text-[11px] font-bold text-[var(--brand-spine)]">
                        Skip {attData.skip}
                      </span>
                    </div>
                    <div className="inline-flex rounded-full p-0.5 bg-[var(--bg-paper)] border border-[var(--border-subtle)] shrink-0">
                      <button
                        type="button"
                        onClick={() => setAttSource('live')}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                          attSource === 'live'
                            ? 'bg-[var(--brand-spine)] text-[#101218]'
                            : 'text-[var(--text-mute)]'
                        }`}
                      >
                        Live
                      </button>
                      <button
                        type="button"
                        onClick={() => setAttSource('erp')}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                          attSource === 'erp'
                            ? 'bg-[var(--brand-spine)] text-[#101218]'
                            : 'text-[var(--text-mute)]'
                        }`}
                      >
                        ERP
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center tnum">
                    <div className="rounded-xl p-2 bg-[var(--bg-paper)] border border-[var(--border-subtle)]">
                      <div
                        className="font-display text-base font-extrabold"
                        style={{ color: 'var(--status-safe)' }}
                      >
                        {attData.attended}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-mute)]">Attended</div>
                    </div>
                    <div className="rounded-xl p-2 bg-[var(--bg-paper)] border border-[var(--border-subtle)]">
                      <div
                        className="font-display text-base font-extrabold"
                        style={{ color: 'var(--status-risk)' }}
                      >
                        {attData.missed}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-mute)]">Missed</div>
                    </div>
                    <div className="rounded-xl p-2 bg-[var(--bg-paper)] border border-[var(--border-subtle)]">
                      <div className="font-display text-base font-extrabold text-[var(--text-ink)]">
                        {attData.held}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-mute)]">Held</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="relative h-2 w-full rounded-full bg-[var(--bg-paper)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: attData.w, backgroundColor: 'var(--status-safe-fill)' }}
                      />
                      <div className="absolute inset-y-0 left-[75%] w-[2px] bg-[var(--text-ink)]/60" />
                    </div>
                    <div className="text-[10.5px] text-[var(--text-mute)] text-right">
                      {attData.note}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: What If */}
              {current.id === 'whatif' && (
                <div className="space-y-2.5">
                  <div className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#10131B] text-white border border-white/15">
                    <div className="flex items-center gap-2 min-w-0 tnum">
                      <span className="w-2 h-2 rounded-full bg-[#F08A38] shrink-0 animate-pulse" />
                      <span className="text-[11px] text-white/60">Live:</span>
                      <span className="text-[11px] text-white/45 line-through">
                        {basePct.toFixed(1)}%
                      </span>
                      <span className="font-display text-sm font-extrabold">
                        {simPct.toFixed(2)}%
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          isPos
                            ? 'bg-[#22C55E]/20 text-[#4ADE80]'
                            : 'bg-[#EF4444]/20 text-[#F87171]'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {delta.toFixed(2)}%
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const resetMap: Record<string, { p: number; a: number }> = {};
                        sharedDemo.baseSubjects.forEach((s) => {
                          resetMap[s.shortCode] = { p: 0, a: 0 };
                        });
                        setSims(resetMap);
                      }}
                      className="rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[10.5px] font-bold text-white shrink-0"
                    >
                      Reset
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {sharedDemo.baseSubjects.map((sub) => {
                      const d = sims[sub.shortCode] || { p: 0, a: 0 };
                      const sp = sub.present + d.p;
                      const st = sub.total + d.p + d.a;
                      const pct = st > 0 ? (sp / st) * 100 : 100;
                      const meta = statusMeta(pct);
                      return (
                        <div
                          key={sub.shortCode}
                          className="spine-inset border border-[var(--border-subtle)] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-[var(--bg-paper)] text-[var(--text-ink)]">
                              {sub.shortCode}
                            </span>
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{ color: meta.text, backgroundColor: meta.bg }}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-display text-xs font-bold truncate text-[var(--text-ink)]">
                              {sub.fullName}
                            </span>
                            <span
                              className="font-display text-sm font-extrabold tnum shrink-0"
                              style={{ color: meta.text }}
                            >
                              {pct.toFixed(1)}%
                            </span>
                          </div>
                          <div className="relative h-1.5 w-full rounded-full bg-[var(--bg-paper)] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{ width: `${Math.min(100, pct)}%`, backgroundColor: meta.fill }}
                            />
                            <div className="absolute inset-y-0 left-[75%] w-[1.5px] bg-[var(--text-ink)]/60" />
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10.5px] tnum">
                            <span className="text-[var(--text-mute)]">
                              {sp}/{st} · {adviceText(sp, st)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setSims((prev) => ({
                                    ...prev,
                                    [sub.shortCode]: {
                                      p: (prev[sub.shortCode]?.p ?? 0) + 1,
                                      a: prev[sub.shortCode]?.a ?? 0,
                                    },
                                  }))
                                }
                                className="px-2 py-0.5 rounded-full font-bold"
                                style={{
                                  backgroundColor: 'var(--status-safe-bg)',
                                  color: 'var(--status-safe)',
                                }}
                              >
                                +P{d.p ? `(${d.p})` : ''}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSims((prev) => ({
                                    ...prev,
                                    [sub.shortCode]: {
                                      p: prev[sub.shortCode]?.p ?? 0,
                                      a: (prev[sub.shortCode]?.a ?? 0) + 1,
                                    },
                                  }))
                                }
                                className="px-2 py-0.5 rounded-full font-bold"
                                style={{
                                  backgroundColor: 'var(--status-risk-bg)',
                                  color: 'var(--status-risk)',
                                }}
                              >
                                +A{d.a ? `(${d.a})` : ''}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 3: Privacy */}
              {current.id === 'privacy' && (
                <div className="spine-inset border border-[var(--border-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-center">
                    <div className="flex-1 rounded-xl p-2.5 bg-[var(--bg-paper)] border border-[var(--border-subtle)]">
                      <Smartphone className="w-4 h-4 mx-auto text-[var(--brand-spine)] mb-1" />
                      <div className="text-[11.5px] font-bold text-[var(--text-ink)]">
                        Your Device
                      </div>
                    </div>
                    <div className="flex flex-col items-center px-1">
                      <div
                        className="w-7 h-[2px] animate-pulse"
                        style={{ backgroundColor: 'var(--status-safe-fill)' }}
                      />
                      <Lock
                        className="w-3 h-3 mt-1"
                        style={{ color: 'var(--status-safe)' }}
                      />
                    </div>
                    <div className="flex-1 rounded-xl p-2.5 bg-[var(--bg-paper)] border border-[var(--border-subtle)]">
                      <Building2 className="w-4 h-4 mx-auto text-[#6F8BFF] mb-1" />
                      <div className="text-[11.5px] font-bold text-[var(--text-ink)]">
                        CGC Portal
                      </div>
                    </div>
                    <div className="flex flex-col items-center px-1">
                      <div className="w-7 h-[2px] bg-[var(--brand-spine)] animate-pulse" />
                      <Trash2 className="w-3 h-3 text-[var(--brand-spine)] mt-1" />
                    </div>
                    <div className="flex-1 rounded-xl p-2.5 bg-[var(--bg-paper)] border border-[var(--border-subtle)]">
                      <LogOut
                        className="w-4 h-4 mx-auto mb-1"
                        style={{ color: 'var(--status-safe)' }}
                      />
                      <div className="text-[11.5px] font-bold text-[var(--text-ink)]">
                        1-Tap Wipe
                      </div>
                    </div>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-mute)] leading-relaxed text-center">
                    Your password is never saved in any database—it goes straight to CGC, your
                    data stays cached on your own device, and logging out clears everything.
                  </p>
                </div>
              )}

              {/* STEP 4: Date-Wise Log */}
              {current.id === 'log' && (() => {
                const activeDay = demoLogDays[Math.min(tourLogIdx, Math.max(0, demoLogDays.length - 1))];
                if (!activeDay) return null;
                return (
                  <div className="spine-inset border border-[var(--border-subtle)] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-ink)] tnum">
                        <Calendar className="w-3.5 h-3.5 text-[var(--brand-spine)] shrink-0" />
                        <span>{activeDay.label}</span>
                      </span>
                      <div className="inline-flex items-center gap-1 tnum">
                        {demoLogDays.map((day, dIdx) => (
                          <button
                            key={day.iso}
                            type="button"
                            onClick={() => setTourLogIdx(dIdx)}
                            className={`px-2 py-1 rounded-xl text-[10.5px] font-bold transition-colors ${
                              dIdx === tourLogIdx
                                ? 'bg-[var(--brand-spine)] text-[#101218]'
                                : 'bg-[var(--bg-paper)] text-[var(--text-mute)] hover:text-[var(--text-ink)]'
                            }`}
                          >
                            {day.dateNum} {day.monthShort}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {activeDay.entries.map((entry, eIdx) => {
                        const isP = entry.status === 'Present';
                        return (
                          <div
                            key={`${activeDay.iso}-${entry.subjectShort}-${eIdx}`}
                            className="rounded-xl bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-3 py-2 flex items-center justify-between gap-2 text-xs tnum"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-extrabold text-[var(--text-ink)]">
                                {entry.subjectShort}
                              </span>
                              <span className="text-[11px] text-[var(--text-mute)] truncate">
                                {entry.timeRange}
                              </span>
                            </div>
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                color: isP ? 'var(--status-safe)' : 'var(--status-risk)',
                                backgroundColor: isP
                                  ? 'var(--status-safe-bg)'
                                  : 'var(--status-risk-bg)',
                              }}
                            >
                              {entry.status}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* STEP 5: Attendance Progress */}
              {current.id === 'progress' && (
                <div className="spine-inset border border-[var(--border-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 text-xs tnum">
                      <span className="font-bold text-[var(--text-ink)]">{activePt.date}</span>
                      <span className="font-display text-sm font-extrabold text-[var(--text-ink)]">
                        {activePt.pct.toFixed(1)}%
                      </span>
                      <span className="text-[var(--text-mute)]">({activePt.frac})</span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          color: isDrop ? 'var(--status-risk)' : 'var(--status-safe)',
                          backgroundColor: isDrop
                            ? 'var(--status-risk-bg)'
                            : 'var(--status-safe-bg)',
                        }}
                      >
                        {activePt.delta}
                      </span>
                    </div>

                    <div className="inline-flex rounded-full p-0.5 bg-[var(--bg-paper)] border border-[var(--border-subtle)] shrink-0">
                      {(['All', '14d', '7d'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setProgRange(r);
                            setScrubIdx(1);
                            setChartReplayKey((k) => k + 1);
                          }}
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                            progRange === r
                              ? 'bg-[var(--brand-spine)] text-[#101218]'
                              : 'text-[var(--text-mute)]'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-mute)]">Slide or hover across the curve</span>
                    <span
                      className="font-bold"
                      style={{
                        color:
                          activePt.skipped > 0 ? 'var(--brand-spine)' : 'var(--status-safe)',
                      }}
                    >
                      {activePt.skipped > 0
                        ? `Skipped ${activePt.skipped} lecture${activePt.skipped > 1 ? 's' : ''}`
                        : 'All lectures attended'}
                    </span>
                  </div>

                  <div
                    ref={scrubRef}
                    data-no-tab-swipe
                    className="relative select-none touch-none"
                    onPointerMove={(e) => updateScrubFromX(e.clientX)}
                    onPointerDown={(e) => updateScrubFromX(e.clientX)}
                  >
                    <svg
                      viewBox="0 0 400 124"
                      className="w-full h-[132px] overflow-visible cursor-crosshair text-[var(--text-ink)]"
                    >
                      <defs>
                        <linearGradient id="tourProgGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#F08A38" stopOpacity="0.38" />
                          <stop offset="65%" stopColor="#F08A38" stopOpacity="0.12" />
                          <stop offset="100%" stopColor="#F08A38" stopOpacity="0.02" />
                        </linearGradient>
                      </defs>

                      <line x1="32" y1="14" x2="380" y2="14" stroke="currentColor" opacity="0.09" />
                      <line x1="32" y1="59" x2="380" y2="59" stroke="currentColor" opacity="0.09" />
                      <line
                        x1="32"
                        y1="104"
                        x2="380"
                        y2="104"
                        stroke="currentColor"
                        opacity="0.09"
                      />
                      <text x="4" y="17" fill="currentColor" opacity="0.45" fontSize="9">
                        100%
                      </text>
                      <text x="8" y="62" fill="currentColor" opacity="0.45" fontSize="9">
                        83%
                      </text>
                      <text x="8" y="107" fill="currentColor" opacity="0.45" fontSize="9">
                        65%
                      </text>

                      <line
                        x1="32"
                        y1={y75.toFixed(1)}
                        x2="380"
                        y2={y75.toFixed(1)}
                        stroke="#34D399"
                        strokeWidth="1.5"
                        strokeDasharray="4 4"
                        opacity="0.75"
                      />

                      <path
                        key={`area-${chartReplayKey}`}
                        d={areaD}
                        fill="url(#tourProgGrad)"
                        className="animate-area-fade"
                      />
                      <path
                        key={`curve-${chartReplayKey}`}
                        d={curveD}
                        fill="none"
                        stroke="#F08A38"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        className="tour-curve-draw"
                      />

                      <line
                        x1={activePt.x.toFixed(1)}
                        y1="10"
                        x2={activePt.x.toFixed(1)}
                        y2="106"
                        stroke="currentColor"
                        strokeDasharray="3 3"
                        opacity="0.32"
                      />
                      <circle
                        cx={activePt.x.toFixed(1)}
                        cy={activePt.y.toFixed(1)}
                        r="5.5"
                        fill="#F08A38"
                        stroke="#FFFFFF"
                        strokeWidth="2.2"
                      />

                      <text x="32" y="120" fill="currentColor" opacity="0.5" fontSize="9">
                        {progressCoords[0].date}
                      </text>
                      <text
                        x="380"
                        y="120"
                        textAnchor="end"
                        fill="currentColor"
                        opacity="0.5"
                        fontSize="9"
                      >
                        {progressCoords[progressCoords.length - 1].date}
                      </text>
                    </svg>
                  </div>
                </div>
              )}

              {/* STEP 5: All Your ERP Data in One Place */}
              {current.id === 'portal-data' && (
                <div className="flex-1 flex flex-col justify-between gap-3">
                  <div className="my-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ERP_MODULES.map(({ label, icon: Icon }) => (
                      <div
                        key={label}
                        className="spine-inset border border-[var(--border-subtle)] px-3 py-2.5 flex items-center gap-2.5"
                      >
                        <span className="w-7 h-7 rounded-xl bg-[var(--brand-soft)] text-[var(--brand-spine)] flex items-center justify-center shrink-0">
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-xs font-bold truncate text-[var(--text-ink)]">
                          {label}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div
                    className="mt-auto rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5"
                    style={{
                      backgroundColor: 'var(--status-warn-bg)',
                      border: '1px solid color-mix(in srgb, var(--status-warn) 28%, transparent)',
                    }}
                  >
                    <Info
                      className="w-4 h-4 shrink-0"
                      style={{ color: 'var(--status-warn)' }}
                    />
                    <span className="text-[11.5px] font-semibold leading-snug text-[var(--text-ink)]">
                      View-only: Use <span className="underline">student.cgc.ac.in</span> to pay
                      fees or upload/download assignments &amp; notes.
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pinned Fixed-Width Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-[var(--border-rule)] shrink-0">
          <div className="flex items-center gap-1.5">
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goTo(idx)}
                aria-label={`Go to step ${idx + 1}: ${s.title}`}
                className={`h-2 rounded-full transition-all duration-200 ${
                  idx === step ? 'w-6 bg-[var(--brand-spine)]' : 'w-2 bg-[var(--text-mute)]/35'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => handleNav(-1)}
              className={`w-[74px] py-2 rounded-full spine-inset border border-[var(--border-subtle)] text-xs font-semibold text-center text-[var(--text-ink)] transition-opacity ${
                isFirst ? 'opacity-35 cursor-not-allowed' : 'hover:opacity-85'
              }`}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => handleNav(1)}
              className="w-[88px] py-2 rounded-full bg-[var(--brand-spine)] text-[#101218] text-xs font-bold text-center hover:opacity-90 transition-opacity"
            >
              {isLast ? 'Done' : 'Next →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
