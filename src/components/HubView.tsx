'use client';

import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  Minus,
  Monitor,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  formatDateDdMmYyyy,
  formatFeeType,
  formatPct,
  formatProgram,
  formatSection,
  formatSemester,
  hasRealValue,
} from '@/lib/format';
import type {
  NavPage,
  PortalSnapshot,
  SubjectSortOrder,
  ThemeMode,
  UserSettings,
} from '@/types/portal';

export type HubSection =
  | 'more'
  | 'fees'
  | 'academic'
  | 'events'
  | 'profile'
  | 'settings';

export interface HubViewProps {
  snapshot: PortalSnapshot;
  section: HubSection;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSelectSection: (page: NavPage) => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  isSyncing: boolean;
  syncToast: string | null;
  onSyncNow: () => void;
  onFullRebuild?: () => void;
  verifyingPortal: boolean;
  verifyMessage: string | null;
  onVerifyPortal: () => void;
  onDownloadDocument?: (url: string, fallbackTitle: string) => void;
}

const EVENT_CATS = ['All', 'Notices', 'Placement', 'Workshop', 'Meeting', 'Sports'] as const;
const GOAL_PRESETS = [75, 80, 85, 90];

/**
 * More Hub & Secondary Modules:
 * - "more": Sync with ERP card + balanced 2-2-2 modules grid (titles only) + Log out card
 * - "profile": Full-width identity tiles (zero roll truncation) + Mentor + Details
 * - "settings": "Attendance Target" dialer + 4 presets + System/Dark/Light theme
 * - "academic": Syllabus, Assignments, Notes (clean short subject filters, zero broken downloads)
 */
export function HubView({
  snapshot,
  section,
  settings,
  onUpdateSettings,
  onSelectSection,
  onOpenLogin,
  onLogout,
  isSyncing,
  syncToast,
  onSyncNow,
  onFullRebuild,
  verifyingPortal,
  verifyMessage,
  onVerifyPortal,
}: HubViewProps) {
  const [feeTab, setFeeTab] = useState<'pending' | 'paid'>('pending');
  const [acadTab, setAcadTab] = useState<'syllabus' | 'assignments' | 'notes'>('syllabus');
  const [notesFilter, setNotesFilter] = useState<string>('All');
  const [eventCat, setEventCat] = useState<string>('All');
  const [profileTab, setProfileTab] = useState<'academic' | 'personal' | 'contact'>('academic');
  const [customGoalInput, setCustomGoalInput] = useState<string>(
    String(settings.attendanceGoal),
  );

  const feeStats = useMemo(() => {
    const pending = snapshot.fees.filter((f) => f.status === 'pending');
    const paid = snapshot.fees.filter((f) => f.status === 'paid');
    const pendingSum = pending.reduce((acc, f) => acc + f.amount, 0);
    const paidSum = paid.reduce((acc, f) => acc + f.amount, 0);
    const total = pendingSum + paidSum;
    const paidPct = total > 0 ? (paidSum / total) * 100 : 100;
    return { pending, paid, pendingSum, paidSum, total, paidPct };
  }, [snapshot.fees]);

  const assignmentList = useMemo(() => {
    const raw = snapshot.academic.assignments ?? [];
    const seen = new Set<string>();
    return raw.filter((asg) => {
      const key = `${asg.subjectShort}|${asg.title}|${asg.dueDate}`.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [snapshot.academic.assignments]);
  const assignmentTotals = useMemo(() => {
    if (assignmentList.length > 0) {
      const submitted = assignmentList.filter((a) => a.status === 'Submitted').length;
      return { submitted, total: assignmentList.length };
    }
    return {
      submitted: snapshot.academic.submittedAssignments,
      total: snapshot.academic.totalAssignments,
    };
  }, [
    assignmentList,
    snapshot.academic.submittedAssignments,
    snapshot.academic.totalAssignments,
  ]);

  // Map full/course names -> concise short codes so Notes filters never duplicate subjects
  const subjectShortMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of snapshot.academic.subjects) {
      const code = s.shortCode.trim().toUpperCase();
      if (!code) continue;
      map.set(code.toLowerCase(), code);
      if (s.fullName) map.set(s.fullName.trim().toLowerCase(), code);
      if (s.courseCode) map.set(s.courseCode.trim().toLowerCase(), code);
    }
    for (const r of snapshot.weeklyRoutine) {
      const code = r.subjectShort.trim().toUpperCase();
      if (!code) continue;
      map.set(code.toLowerCase(), code);
      if (r.subjectName) map.set(r.subjectName.trim().toLowerCase(), code);
    }
    return map;
  }, [snapshot.academic.subjects, snapshot.weeklyRoutine]);

  const resolveShortSubject = (raw: string): string => {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) return 'General';
    const mapped = subjectShortMap.get(cleaned.toLowerCase());
    if (mapped) return mapped;
    // Partial match against known full names
    for (const [k, code] of subjectShortMap.entries()) {
      if (k.length > 4 && (cleaned.toLowerCase().includes(k) || k.includes(cleaned.toLowerCase()))) {
        return code;
      }
    }
    // Clean short fallback
    if (cleaned.length <= 8) return cleaned.toUpperCase();
    return cleaned
      .split(/\s+/)
      .filter((w) => w.length > 2 && !/^(and|the|for|with|using)$/i.test(w))
      .slice(0, 4)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || cleaned.slice(0, 6).toUpperCase();
  };

  const normalizedNotes = useMemo(
    () =>
      snapshot.academic.recentContent.map((item) => ({
        ...item,
        shortSubject: resolveShortSubject(item.subject),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot.academic.recentContent, subjectShortMap],
  );

  const noteSubjectFilters = useMemo(() => {
    const uniq = Array.from(
      new Set(normalizedNotes.map((n) => n.shortSubject).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));
    return ['All', ...uniq];
  }, [normalizedNotes]);

  const filteredEvents = useMemo(() => {
    if (eventCat === 'All') return snapshot.events;
    return snapshot.events.filter((e) => e.category === eventCat);
  }, [snapshot.events, eventCat]);

  const profileRows = useMemo(() => {
    const rawMap =
      profileTab === 'academic'
        ? snapshot.profile.academic
        : profileTab === 'personal'
          ? snapshot.profile.personal
          : snapshot.profile.contact;
    return Object.entries(rawMap).filter(([, val]) => {
      if (!hasRealValue(val)) return false;
      if (/^offline$/i.test(val.trim())) return false;
      if (/\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}/.test(val)) return false;
      return true;
    });
  }, [snapshot.profile, profileTab]);

  const initials = snapshot.identity.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const syncedDateTime = useMemo(() => {
    const d = new Date(snapshot.syncedAt);
    if (Number.isNaN(d.getTime())) return 'Recently';
    return `${formatDateDdMmYyyy(snapshot.syncedAt)} · ${d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }, [snapshot.syncedAt]);

  const setGoalPct = (val: number) => {
    const clamped = Math.min(100, Math.max(30, Math.round(val)));
    setCustomGoalInput(String(clamped));
    onUpdateSettings({ attendanceGoal: clamped });
  };

  const goalFrac = (Math.min(100, Math.max(30, settings.attendanceGoal)) - 30) / 70;
  const goalRangeFill = `calc(${(goalFrac * 100).toFixed(4)}% + ${(11 - 22 * goalFrac).toFixed(2)}px)`;

  return (
    <div className="space-y-5">
      {/* MORE HUB */}
      {section === 'more' && (
        <div className="space-y-5">
          {/* Responsive Sync with ERP Dark-Glass Card */}
          <section className="glass-dark-card p-4 sm:p-6 text-white flex flex-col min-[360px]:flex-row min-[360px]:items-center justify-between gap-3 sm:gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white">
                  Sync with ERP
                </h2>
                <span className="rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[11px] font-semibold tnum text-white/90">
                  ID: {snapshot.identity.studentId}
                </span>
              </div>
              <p className="text-xs text-[#9CA3B4] tnum truncate">
                Last synced {syncedDateTime}
              </p>
            </div>

            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="w-full min-[360px]:w-auto min-h-[38px] rounded-full bg-[var(--brand-spine)] px-4 py-2 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-60 transition-opacity shrink-0 shadow-[0_6px_18px_-4px_rgba(240,138,56,0.45)]"
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : syncToast ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{isSyncing ? 'Syncing…' : syncToast ? 'Synced' : 'Sync now'}</span>
            </button>
          </section>

          {/* Balanced 2-2-2 Modules Grid (Titles Only) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {(
              [
                { id: 'marks' as NavPage, title: 'Results', icon: Trophy },
                { id: 'datesheet' as NavPage, title: 'Up-Coming Exams', icon: GraduationCap },
                { id: 'fees' as NavPage, title: 'Fees', icon: Wallet },
                { id: 'academic' as NavPage, title: 'Academic', icon: BookOpen },
                { id: 'events' as NavPage, title: 'Events & Notices', icon: Megaphone },
                { id: 'settings' as NavPage, title: 'Settings', icon: SlidersHorizontal },
              ] as const
            ).map(({ id, title, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectSection(id)}
                className="spine-card p-5 flex items-center justify-between gap-3 text-left hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="h-11 w-11 rounded-[16px] shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      color: 'var(--brand-spine)',
                    }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-bold text-[var(--text-ink)] truncate">
                    {title}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-mute)]" />
              </button>
            ))}
          </div>

          {/* Responsive Log Out Card */}
          <section className="spine-card p-4 sm:p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[var(--text-ink)]">Account Session</div>
              <div className="text-xs text-[var(--text-mute)] tnum truncate">
                {snapshot.identity.name} · ID: {snapshot.identity.studentId}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="shrink-0 min-h-[36px] rounded-full border border-[var(--border-rule)] px-3.5 py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
              style={{ color: 'var(--status-risk)', backgroundColor: 'var(--status-risk-bg)' }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </section>
        </div>
      )}

      {/* FEES */}
      {section === 'fees' && (
        <div className="space-y-4">
          <div className="spine-card p-4 sm:p-6 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs text-[var(--text-mute)]">Pending balance</div>
                <div
                  className="text-2xl sm:text-3xl font-bold font-display tnum truncate"
                  style={{
                    color: feeStats.pendingSum > 0 ? 'var(--status-warn)' : 'var(--status-safe)',
                  }}
                >
                  ₹{feeStats.pendingSum.toLocaleString('en-IN')}
                </div>
              </div>

              <div className="spine-segment shrink-0 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setFeeTab('pending')}
                  className={`spine-seg-btn !px-2.5 !py-1 !text-[11px] sm:!px-3.5 sm:!py-1.5 sm:!text-xs ${
                    feeTab === 'pending' ? 'active' : ''
                  }`}
                >
                  Pending ({feeStats.pending.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFeeTab('paid')}
                  className={`spine-seg-btn !px-2.5 !py-1 !text-[11px] sm:!px-3.5 sm:!py-1.5 sm:!text-xs ${
                    feeTab === 'paid' ? 'active' : ''
                  }`}
                >
                  Paid ({feeStats.paid.length})
                </button>
              </div>
            </div>

            <div className="tnum text-xs text-[var(--text-secondary)]">
              Paid ₹{feeStats.paidSum.toLocaleString('en-IN')} / ₹
              {feeStats.total.toLocaleString('en-IN')} ({formatPct(feeStats.paidPct)}%)
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
              <div
                className="bar-fill h-full rounded-full"
                style={{
                  transform: `scaleX(${Math.max(0.03, feeStats.paidPct / 100)})`,
                  backgroundColor: 'var(--status-safe-fill)',
                }}
              />
            </div>
          </div>

          <div className="spine-card overflow-hidden divide-y divide-[var(--border-rule)]">
            {(feeTab === 'pending' ? feeStats.pending : feeStats.paid).length === 0 ? (
              <div className="p-6 text-xs text-[var(--text-mute)]">
                {feeTab === 'pending' ? 'No pending fee items.' : 'No paid fee receipts.'}
              </div>
            ) : (
              (feeTab === 'pending' ? feeStats.pending : feeStats.paid).map((fee) => (
                <div key={fee.id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--text-ink)]">
                      {formatFeeType(fee.feeType)}
                    </div>
                    <div className="mt-0.5 tnum text-xs text-[var(--text-mute)]">
                      {fee.academicYear} {formatSemester(fee.semester)}
                      {fee.receiptDate ? ` · Paid ${formatDateDdMmYyyy(fee.receiptDate)}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="tnum text-base font-bold text-[var(--text-ink)]">
                      ₹{fee.amount.toLocaleString('en-IN')}
                    </div>
                    <span
                      className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        color: fee.status === 'pending' ? 'var(--status-warn)' : 'var(--status-safe)',
                        backgroundColor:
                          fee.status === 'pending'
                            ? 'var(--status-warn-bg)'
                            : 'var(--status-safe-bg)',
                      }}
                    >
                      {fee.status === 'pending' ? 'Due' : 'Paid'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ACADEMIC */}
      {section === 'academic' && (
        <div className="space-y-4">
          <div className="spine-card p-4 sm:p-5 space-y-3">
            {/* Row 1: Full-width 3-col capsule on mobile/tablet, compact inline on desktop */}
            <div
              data-no-tab-swipe
              className="grid grid-cols-3 md:inline-flex w-full md:w-auto items-center gap-1 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-1"
            >
              <button
                type="button"
                onClick={() => setAcadTab('syllabus')}
                className={`spine-seg-btn !px-1.5 sm:!px-3.5 md:!px-4 !py-1.5 whitespace-nowrap text-center !text-[11px] sm:!text-xs !font-bold ${
                  acadTab === 'syllabus' ? 'active' : ''
                }`}
              >
                Syllabus
              </button>
              <button
                type="button"
                onClick={() => setAcadTab('assignments')}
                className={`spine-seg-btn !px-1.5 sm:!px-3.5 md:!px-4 !py-1.5 whitespace-nowrap text-center !text-[11px] sm:!text-xs !font-bold ${
                  acadTab === 'assignments' ? 'active' : ''
                }`}
              >
                Assignments ({assignmentTotals.total})
              </button>
              <button
                type="button"
                onClick={() => setAcadTab('notes')}
                className={`spine-seg-btn !px-1.5 sm:!px-3.5 md:!px-4 !py-1.5 whitespace-nowrap text-center !text-[11px] sm:!text-xs !font-bold ${
                  acadTab === 'notes' ? 'active' : ''
                }`}
              >
                Notes ({normalizedNotes.length})
              </button>
            </div>

            {/* Row 2: Completion Status Strip */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-xs font-medium text-[var(--text-mute)]">
                Assignment Completion
              </span>
              <span
                className="tnum rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0"
                style={{ color: 'var(--status-safe)', backgroundColor: 'var(--status-safe-bg)' }}
              >
                {assignmentTotals.submitted}/{assignmentTotals.total} submitted
              </span>
            </div>
          </div>

          {acadTab === 'syllabus' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {snapshot.academic.subjects.map((sub) => (
                <div key={sub.shortCode} className="spine-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[var(--text-ink)] break-words leading-snug">
                        {sub.fullName}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[var(--bg-inset)] border border-[var(--border-rule)] text-[var(--text-secondary)]">
                          {sub.shortCode}
                        </span>
                        <span className="tnum text-xs text-[var(--text-mute)]">
                          {sub.courseCode}
                        </span>
                      </div>
                    </div>
                    <span className="tnum text-sm font-bold text-[var(--text-ink)] shrink-0">
                      {sub.syllabusPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
                    <div
                      className="bar-fill h-full rounded-full"
                      style={{
                        transform: `scaleX(${Math.max(0.02, sub.syllabusPct / 100)})`,
                        backgroundColor: 'var(--status-safe-fill)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {acadTab === 'assignments' && (
            <div className="spine-card overflow-hidden">
              {assignmentList.length === 0 ? (
                <div className="p-5 text-xs text-[var(--text-mute)] tnum">
                  {assignmentTotals.submitted}/{assignmentTotals.total} submitted.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-rule)]">
                  {assignmentList.map((asg) => {
                    const done = asg.status === 'Submitted';
                    return (
                      <div
                        key={asg.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-ink)]">
                              {asg.subjectShort}
                            </span>
                            <span className="tnum text-[11px] text-[var(--text-mute)]">
                              {asg.assignedDate ? `Assigned ${formatDateDdMmYyyy(asg.assignedDate)}` : ''}
                              {asg.dueDate ? ` · Due ${formatDateDdMmYyyy(asg.dueDate)}` : ''}
                            </span>
                          </div>
                          <div className="font-semibold text-[var(--text-ink)] break-words line-clamp-2 leading-relaxed">
                            {asg.title}
                          </div>
                        </div>

                        <span
                          className="shrink-0 self-start sm:self-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            color: done ? 'var(--status-safe)' : 'var(--status-warn)',
                            backgroundColor: done
                              ? 'var(--status-safe-bg)'
                              : 'var(--status-warn-bg)',
                          }}
                        >
                          {asg.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {acadTab === 'notes' && (
            <div className="space-y-3">
              <div
                data-no-tab-swipe
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
              >
                {noteSubjectFilters.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setNotesFilter(sub)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold min-h-[34px] border transition-colors ${
                      notesFilter === sub
                        ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                        : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              <div className="spine-card p-4 sm:p-5">
                {normalizedNotes.length === 0 ? (
                  <div className="p-2 text-xs text-[var(--text-mute)]">
                    No notes uploaded yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {normalizedNotes
                      .filter(
                        (item) => notesFilter === 'All' || item.shortSubject === notesFilter,
                      )
                      .map((item, idx) => (
                        <div
                          key={`${item.shortSubject}-${item.title}-${idx}`}
                          className="spine-inset border border-[var(--border-subtle)] p-3.5 min-w-0 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-full bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                              {item.shortSubject}
                            </span>
                            <span className="tnum text-[11px] text-[var(--text-mute)]">
                              {item.date ? formatDateDdMmYyyy(item.date) : item.docType}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-[var(--text-ink)] break-words line-clamp-2 leading-snug">
                            {item.title}
                          </div>
                          {item.date && item.docType && (
                            <div className="text-[11px] text-[var(--text-mute)]">
                              {item.docType}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* EVENTS & NOTICES */}
      {section === 'events' && (
        <div className="space-y-4">
          <div
            data-no-tab-swipe
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          >
            {EVENT_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setEventCat(cat)}
                className={`shrink-0 min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors ${
                  eventCat === cat
                    ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                {cat === 'Notices' ? `Notices (${snapshot.notices.length})` : cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {eventCat !== 'Notices' && (
              <div
                className={`spine-card p-5 space-y-3 ${
                  eventCat === 'All' ? 'lg:col-span-7' : 'lg:col-span-12'
                }`}
              >
                <h3 className="text-sm font-bold text-[var(--text-ink)]">
                  Events ({filteredEvents.length})
                </h3>
                {filteredEvents.length === 0 ? (
                  <div className="text-xs text-[var(--text-mute)]">
                    No {eventCat === 'All' ? '' : `${eventCat.toLowerCase()} `}events found.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-rule)]">
                    {filteredEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--text-ink)]">
                            {ev.title}
                          </div>
                          <div className="tnum text-xs text-[var(--text-mute)]">
                            {formatDateDdMmYyyy(ev.fromDate)} {ev.startTime} to{' '}
                            {formatDateDdMmYyyy(ev.toDate)} {ev.endTime}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                          {ev.category}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(eventCat === 'All' || eventCat === 'Notices') && (
              <div
                className={`spine-card p-5 space-y-2.5 ${
                  eventCat === 'Notices' ? 'lg:col-span-12' : 'lg:col-span-5'
                }`}
              >
                <h3 className="text-sm font-bold text-[var(--text-ink)]">
                  Notices ({snapshot.notices.length})
                </h3>
                {snapshot.notices.length === 0 ? (
                  <div className="text-xs text-[var(--text-mute)]">No active circulars.</div>
                ) : (
                  <div className="divide-y divide-[var(--border-rule)]">
                    {snapshot.notices.map((n) => (
                      <div key={n.id} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                        <div className="text-xs font-semibold text-[var(--text-ink)]">
                          {n.title}
                        </div>
                        <div className="tnum text-[11px] text-[var(--text-mute)]">
                          {formatDateDdMmYyyy(n.date)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PROFILE */}
      {section === 'profile' && (
        <div className="space-y-4">
          <div className="spine-card p-5 sm:p-6 space-y-5">
            {/* Header Row: Photo, Name, Program */}
            <div className="flex items-center gap-4 min-w-0">
              {snapshot.identity.photoDataUrl ? (
                <div className="w-[72px] sm:w-[82px] aspect-[3/4] shrink-0 rounded-[18px] border border-[var(--border-rule)] bg-[var(--bg-inset)] overflow-hidden">
                  <img
                    src={snapshot.identity.photoDataUrl}
                    alt={snapshot.identity.name}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              ) : (
                <div className="flex w-[72px] sm:w-[82px] aspect-[3/4] shrink-0 items-center justify-center rounded-[18px] bg-[var(--brand-soft)] border border-[var(--border-rule)] text-2xl font-bold text-[var(--brand-spine)]">
                  {initials || 'ST'}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <h2 className="text-xl font-bold text-[var(--text-ink)] break-words leading-tight">
                  {snapshot.identity.name}
                </h2>
                <p className="text-xs font-medium text-[var(--text-secondary)] break-words">
                  {formatProgram(snapshot.identity.program, true)}
                </p>
              </div>
            </div>

            {/* Full-Width Responsive Identity Tiles (Zero Truncation) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <div className="spine-inset border border-[var(--border-rule)] px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-mute)]">
                  ID / GR No.
                </div>
                <div className="mt-1 text-xs font-bold tnum text-[var(--text-ink)] break-all">
                  {snapshot.identity.studentId}
                </div>
              </div>
              {hasRealValue(snapshot.identity.rollNo) && (
                <div className="spine-inset border border-[var(--border-rule)] px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-mute)]">
                    Roll No.
                  </div>
                  <div className="mt-1 text-xs font-bold tnum text-[var(--text-ink)] break-all">
                    {snapshot.identity.rollNo}
                  </div>
                </div>
              )}
              {formatSemester(snapshot.identity.semester) && (
                <div className="spine-inset border border-[var(--border-rule)] px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-mute)]">
                    Semester
                  </div>
                  <div className="mt-1 text-xs font-bold tnum text-[var(--text-ink)]">
                    {formatSemester(snapshot.identity.semester).replace(/^Sem\s+/i, '')}
                  </div>
                </div>
              )}
              {formatSection(snapshot.identity.classSection) && (
                <div className="spine-inset border border-[var(--border-rule)] px-3.5 py-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-mute)]">
                    Section
                  </div>
                  <div className="mt-1 text-xs font-bold tnum text-[var(--text-ink)]">
                    {formatSection(snapshot.identity.classSection).replace(/^Sec\s+/i, '')}
                  </div>
                </div>
              )}
              {hasRealValue(snapshot.identity.cgpa) && (
                <div
                  className="rounded-[18px] border border-[var(--border-rule)] px-3.5 py-2.5"
                  style={{ backgroundColor: 'var(--status-safe-bg)' }}
                >
                  <div
                    className="text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--status-safe)' }}
                  >
                    CGPA
                  </div>
                  <div
                    className="mt-1 text-xs font-bold tnum"
                    style={{ color: 'var(--status-safe)' }}
                  >
                    {snapshot.identity.cgpa}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="spine-card p-5 lg:col-span-4 space-y-3">
              <div className="text-xs font-semibold text-[var(--brand-spine)]">
                Mentor
              </div>
              <div className="text-base font-bold text-[var(--text-ink)]">
                {snapshot.mentor.name || 'Not assigned'}
              </div>
              {hasRealValue(snapshot.mentor.department) && (
                <div className="text-xs text-[var(--text-secondary)]">
                  {snapshot.mentor.department}
                </div>
              )}
              <div className="pt-2 border-t border-[var(--border-rule)] space-y-2 text-xs text-[var(--text-mute)]">
                {hasRealValue(snapshot.mentor.email) && (
                  <div className="flex items-center gap-2 break-all">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span>{snapshot.mentor.email}</span>
                  </div>
                )}
                {hasRealValue(snapshot.mentor.contact) && (
                  <div className="flex items-center gap-2 tnum">
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    <span>{snapshot.mentor.contact}</span>
                  </div>
                )}
                {hasRealValue(snapshot.mentor.location) && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>{snapshot.mentor.location}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="spine-card p-5 lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-ink)]">Details</h3>
                <div
                  data-no-tab-swipe
                  className="spine-segment max-w-full overflow-x-auto no-scrollbar"
                >
                  {(['academic', 'personal', 'contact'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setProfileTab(t)}
                      className={`spine-seg-btn capitalize ${profileTab === t ? 'active' : ''}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[var(--border-rule)]">
                {profileRows.map(([k, v]) => (
                  <div
                    key={k}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                  >
                    <span className="text-[var(--text-mute)]">{k}</span>
                    <span className="font-semibold text-[var(--text-ink)] sm:text-right break-words tnum">
                      {k === 'Semester'
                        ? formatSemester(v)
                        : k === 'Program / Stream'
                          ? formatProgram(v)
                          : k === 'Birth Date' || k === 'Date of Birth'
                            ? formatDateDdMmYyyy(v)
                            : v}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {section === 'settings' && (
        <div className="spine-card p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Attendance Target Custom Dialer + 4 Presets */}
            <div className="spine-inset p-4 sm:p-5 border border-[var(--border-rule)] space-y-4 md:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-[var(--text-ink)]">
                  Attendance Target
                </div>

                {/* Compact Stepper + Direct Input Pill (zero clipping on 3-digit 100%) */}
                <div
                  data-no-tab-swipe
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-paper)] border border-[var(--border-subtle)] p-1 shrink-0 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => setGoalPct(settings.attendanceGoal - 1)}
                    disabled={settings.attendanceGoal <= 30}
                    aria-label="Decrease target percentage"
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-ink)] hover:bg-[var(--bg-inset)] disabled:opacity-35 transition-colors shrink-0"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>

                  <label className="inline-flex items-center justify-center rounded-full bg-[var(--brand-soft)] min-w-[64px] px-3 py-1 cursor-text shrink-0 whitespace-nowrap">
                    <input
                      type="number"
                      min={30}
                      max={100}
                      value={customGoalInput}
                      onChange={(e) => {
                        setCustomGoalInput(e.target.value);
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 30 && n <= 100) {
                          onUpdateSettings({ attendanceGoal: Math.round(n) });
                        }
                      }}
                      onBlur={() => setGoalPct(Number(customGoalInput) || settings.attendanceGoal)}
                      aria-label="Custom goal percentage"
                      className="goal-input w-[3.4ch] min-w-[36px] bg-transparent text-xs tnum font-extrabold text-[var(--brand-spine)] focus:outline-none text-center"
                    />
                    <span className="text-xs font-extrabold text-[var(--brand-spine)] shrink-0">%</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setGoalPct(settings.attendanceGoal + 1)}
                    disabled={settings.attendanceGoal >= 100}
                    aria-label="Increase target percentage"
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-ink)] hover:bg-[var(--bg-inset)] disabled:opacity-35 transition-colors shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Presets + Responsive Range Slider (stacked on mobile, side-by-side on md+) */}
              <div className="grid grid-cols-1 md:grid-cols-12 md:items-center gap-3">
                {/* 4 Presets */}
                <div className="grid grid-cols-4 gap-2 md:col-span-5">
                  {GOAL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGoalPct(preset)}
                      className={`min-h-[42px] rounded-full text-xs font-bold tnum border transition-colors ${
                        settings.attendanceGoal === preset
                          ? 'bg-[var(--brand-spine)] text-white border-[var(--brand-spine)]'
                          : 'bg-[var(--bg-paper)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                      }`}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>

                {/* Full-Width Responsive Range Slider (30% - 100%, clipped track + exact tick & thumb alignment) */}
                <div
                  data-no-tab-swipe
                  className="md:col-span-7 rounded-[18px] bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-4 pt-3 pb-2.5 space-y-1.5"
                >
                  <div className="relative h-[22px] w-full flex items-center">
                    <div className="relative h-2 w-full rounded-full overflow-hidden bg-[var(--bg-inset)] border border-[var(--border-rule)]">
                      <div
                        className="h-full rounded-full bg-[var(--brand-spine)]"
                        style={{ width: goalRangeFill }}
                      />
                    </div>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      value={settings.attendanceGoal}
                      onChange={(e) => setGoalPct(Number(e.target.value))}
                      aria-label="Slide attendance target"
                      className="goal-range absolute inset-0 w-full h-full appearance-none bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="relative h-4 text-[10px] font-semibold tnum text-[var(--text-mute)]">
                    <span className="absolute left-0 top-0">30%</span>
                    <span
                      className="absolute top-0 -translate-x-1/2"
                      style={{ left: 'calc(64.2857% - 3.14px)' }}
                    >
                      75%
                    </span>
                    <span className="absolute right-0 top-0">100%</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="spine-inset p-4 border border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-bold text-[var(--text-ink)]">Theme</div>
              <div
                data-no-tab-swipe
                className="spine-segment max-w-full overflow-x-auto no-scrollbar"
              >
                {(
                  [
                    { id: 'auto', label: 'System', icon: Monitor },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'light', label: 'Light', icon: Sun },
                  ] as { id: ThemeMode; label: string; icon: typeof Sun }[]
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: id })}
                    className={`spine-seg-btn inline-flex items-center gap-1 ${
                      settings.theme === id ? 'active' : ''
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="spine-inset p-4 border border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-bold text-[var(--text-ink)]">Subject order</div>
              <div
                data-no-tab-swipe
                className="spine-segment max-w-full overflow-x-auto no-scrollbar"
              >
                {(
                  [
                    { id: 'default', label: 'At risk' },
                    { id: 'low-high', label: 'Low-high' },
                    { id: 'high-low', label: 'High-low' },
                  ] as { id: SubjectSortOrder; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ subjectSort: opt.id })}
                    className={`spine-seg-btn ${settings.subjectSort === opt.id ? 'active' : ''}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="spine-inset p-4 border border-[var(--border-rule)] flex items-center justify-between gap-3 cursor-pointer">
              <div className="text-sm font-bold text-[var(--text-ink)]">Today alerts</div>
              <input
                type="checkbox"
                checked={settings.showFeeAlert}
                onChange={(e) => onUpdateSettings({ showFeeAlert: e.target.checked })}
                className="h-5 w-5 accent-[var(--brand-spine)] rounded"
              />
            </label>

            <label className="spine-inset p-4 border border-[var(--border-rule)] flex items-center justify-between gap-3 cursor-pointer">
              <div className="text-sm font-bold text-[var(--text-ink)]">
                Auto-sync on open
              </div>
              <input
                type="checkbox"
                checked={settings.autoRefreshOnOpen}
                onChange={(e) =>
                  onUpdateSettings({ autoRefreshOnOpen: e.target.checked })
                }
                className="h-5 w-5 accent-[var(--brand-spine)] rounded"
              />
            </label>

            {/* Verify ERP Session Row */}
            <div className="spine-inset p-4 border border-[var(--border-rule)] md:col-span-2 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-bold text-[var(--text-ink)]">
                  Verify Session
                </div>
                {verifyMessage ? (
                  <div
                    className="inline-flex items-center gap-1.5 text-xs font-semibold tnum"
                    style={{ color: 'var(--status-safe)' }}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>{verifyMessage}</span>
                  </div>
                ) : (
                  <div className="text-xs text-[var(--text-mute)]">
                    Confirm live portal access with student.cgc.ac.in
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onVerifyPortal}
                disabled={verifyingPortal}
                className="spine-control shrink-0 min-h-[38px] px-4 py-2 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-2"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[var(--brand-spine)] ${verifyingPortal ? 'animate-spin' : ''}`}
                />
                <span>{verifyingPortal ? 'Verifying…' : 'Verify'}</span>
              </button>
            </div>

            {/* Full Semester Rebuild Escape Hatch */}
            {onFullRebuild && (
              <div className="spine-inset p-4 border border-[var(--border-rule)] md:col-span-2 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-bold text-[var(--text-ink)]">
                    Full Rebuild
                  </div>
                  <div className="text-xs text-[var(--text-mute)]">
                    Re-fetch entire semester attendance history, timetable &amp; portal modules
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onFullRebuild}
                  disabled={isSyncing}
                  className="spine-control shrink-0 min-h-[38px] px-4 py-2 text-xs font-semibold text-[var(--text-ink)] inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[var(--brand-spine)] ${isSyncing ? 'animate-spin' : ''}`}
                  />
                  <span>{isSyncing ? 'Syncing…' : 'Rebuild'}</span>
                </button>
              </div>
            )}

            {/* Desktop Keyboard Shortcuts Reference (Shown only on laptop/desktop >= 1024px) */}
            <div className="hidden lg:block spine-inset p-4 sm:p-5 border border-[var(--border-rule)] md:col-span-2 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-[var(--text-ink)]">
                  Keyboard Shortcuts
                </div>
                <span className="rounded-full bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-mute)]">
                  Desktop navigation
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                {[
                  { keys: '1 – 5', label: 'Switch dock tabs' },
                  { keys: '← / →', label: 'Previous / next tab' },
                  { keys: 'R', label: 'Sync portal' },
                  { keys: 'T', label: 'Cycle theme' },
                  { keys: 'M', label: 'Results' },
                  { keys: 'E', label: 'Up-Coming Exams' },
                  { keys: 'A / F', label: 'Academic / Fees' },
                  { keys: 'S / Esc', label: 'Settings / Back' },
                ].map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--bg-paper)] border border-[var(--border-subtle)] px-3 py-2"
                  >
                    <span className="text-[var(--text-secondary)] truncate">
                      {item.label}
                    </span>
                    <kbd className="shrink-0 rounded-md bg-[var(--bg-inset)] border border-[var(--border-rule)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--text-ink)]">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[var(--text-mute)]">
              <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--status-safe)' }} />
              Local device cache only
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenLogin}
                className="spine-control !rounded-full px-4 py-2 text-xs font-semibold text-[var(--text-ink)] min-h-[38px]"
              >
                Switch account
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-full border border-[var(--border-rule)] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 min-h-[38px]"
                style={{ color: 'var(--status-risk)', backgroundColor: 'var(--status-risk-bg)' }}
              >
                <LogOut className="h-3.5 w-3.5" />
                Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
