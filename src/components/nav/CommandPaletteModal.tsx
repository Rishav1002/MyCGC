'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  ChevronRight,
  ClipboardCheck,
  CornerDownLeft,
  Info,
  LogOut,
  PlayCircle,
  Search,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import { formatDateDdMmYyyy } from '@/lib/format';
import { NAV_PAGE_META, SYNC_MODES } from '@/lib/nav-config';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import type { NavPage, PortalSnapshot, SubjectAttendance } from '@/types/portal';

type CommandGroup = 'Pages' | 'Subjects' | 'Exams & Academic' | 'Actions';

const GROUP_ORDER: CommandGroup[] = [
  'Pages',
  'Subjects',
  'Exams & Academic',
  'Actions',
];

interface CommandEntry {
  id: string;
  group: CommandGroup;
  title: string;
  subtitle?: string;
  badge?: string;
  searchText: string;
  icon: LucideIcon;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  snapshot: PortalSnapshot;
  subjects: SubjectAttendance[];
  onNavigate: (page: NavPage) => void;
  onQuickSync: () => void;
  onFullSync: () => void;
  onToggleTheme: () => void;
  onOpenTour: () => void;
  onOpenPrivacy: () => void;
  onLogout: () => void;
}

interface PageCommandDef {
  page: NavPage;
  title: string;
  aliases: string;
  icon: LucideIcon;
}

const PAGE_DEFS: PageCommandDef[] = [
  {
    page: 'today',
    title: NAV_PAGE_META.today.label,
    aliases: 'home dashboard overview live lecture schedule',
    icon: NAV_PAGE_META.today.icon,
  },
  {
    page: 'attendance',
    title: NAV_PAGE_META.attendance.label,
    aliases: 'bunk what if simulator percentage skip attend goal',
    icon: NAV_PAGE_META.attendance.icon,
  },
  {
    page: 'routine',
    title: NAV_PAGE_META.routine.label,
    aliases: 'timetable schedule routine daily calendar lectures',
    icon: NAV_PAGE_META.routine.icon,
  },
  {
    page: 'marks',
    title: NAV_PAGE_META.marks.label,
    aliases: 'grades cgpa sgpa mst scores provisional',
    icon: NAV_PAGE_META.marks.icon,
  },
  {
    page: 'datesheet',
    title: NAV_PAGE_META.datesheet.label,
    aliases: 'datesheet hall ticket exam schedule',
    icon: NAV_PAGE_META.datesheet.icon,
  },
  {
    page: 'academic',
    title: NAV_PAGE_META.academic.label,
    aliases: 'syllabus notes e-content assignments lab manual scheme',
    icon: NAV_PAGE_META.academic.icon,
  },
  {
    page: 'fees',
    title: NAV_PAGE_META.fees.label,
    aliases: 'receipt dues payment pending challan',
    icon: NAV_PAGE_META.fees.icon,
  },
  {
    page: 'events',
    title: NAV_PAGE_META.events.label,
    aliases: 'notices announcements holidays events campus',
    icon: NAV_PAGE_META.events.icon,
  },
  {
    page: 'profile',
    title: NAV_PAGE_META.profile.label,
    aliases: 'student identity enrollment roll mentor',
    icon: NAV_PAGE_META.profile.icon,
  },
  {
    page: 'settings',
    title: NAV_PAGE_META.settings.label,
    aliases: 'preferences theme dark light goal semester sync',
    icon: NAV_PAGE_META.settings.icon,
  },
];

function matchesQuery(searchText: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  return tokens.every((token) => searchText.includes(token));
}

function CommandPaletteContent({
  onClose,
  snapshot,
  subjects,
  onNavigate,
  onQuickSync,
  onFullSync,
  onToggleTheme,
  onOpenTour,
  onOpenPrivacy,
  onLogout,
}: Omit<CommandPaletteModalProps, 'open'>) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  useFocusTrap(true, panelRef, onClose);

  const runAndClose = useCallback(
    (fn: () => void) => {
      onClose();
      fn();
    },
    [onClose],
  );

  // Build 100% client-side search index from in-memory snapshot
  const index = useMemo(() => {
    const pctByCode = new Map<string, SubjectAttendance>();
    for (const s of subjects) {
      if (s.shortCode) pctByCode.set(s.shortCode.trim().toUpperCase(), s);
      if (s.courseCode) pctByCode.set(s.courseCode.trim().toUpperCase(), s);
    }

    const pages: CommandEntry[] = PAGE_DEFS.map((def) => ({
      id: `page:${def.page}`,
      group: 'Pages',
      title: def.title,
      subtitle: 'Go to section',
      searchText: `${def.title} ${def.page} ${def.aliases}`.toLowerCase(),
      icon: def.icon,
      onSelect: () => runAndClose(() => onNavigate(def.page)),
    }));

    const seenSubjects = new Set<string>();
    const subjectEntries: CommandEntry[] = [];
    for (const acSub of snapshot.academic.subjects) {
      const key = (acSub.shortCode || acSub.courseCode || acSub.fullName)
        .trim()
        .toUpperCase();
      if (!key || seenSubjects.has(key)) continue;
      seenSubjects.add(key);

      const liveSub =
        pctByCode.get(acSub.shortCode.trim().toUpperCase()) ??
        pctByCode.get(acSub.courseCode.trim().toUpperCase());
      const badge =
        liveSub && liveSub.total > 0
          ? `${Math.round(liveSub.portalPct)}%`
          : undefined;

      subjectEntries.push({
        id: `sub:${key}`,
        group: 'Subjects',
        title: `${acSub.shortCode} · ${acSub.fullName}`,
        subtitle: acSub.courseCode || undefined,
        badge,
        searchText: `${acSub.shortCode} ${acSub.fullName} ${acSub.courseCode}`.toLowerCase(),
        icon: NAV_PAGE_META.attendance.icon,
        onSelect: () => runAndClose(() => onNavigate('attendance')),
      });
    }

    // Include any derived subjects missing from academic.subjects
    for (const liveSub of subjects) {
      const key = (liveSub.shortCode || liveSub.courseCode || liveSub.fullName)
        .trim()
        .toUpperCase();
      if (!key || seenSubjects.has(key)) continue;
      seenSubjects.add(key);

      subjectEntries.push({
        id: `sub:${key}`,
        group: 'Subjects',
        title: `${liveSub.shortCode} · ${liveSub.fullName}`,
        subtitle: liveSub.courseCode || undefined,
        badge: liveSub.total > 0 ? `${Math.round(liveSub.portalPct)}%` : undefined,
        searchText: `${liveSub.shortCode} ${liveSub.fullName} ${liveSub.courseCode}`.toLowerCase(),
        icon: NAV_PAGE_META.attendance.icon,
        onSelect: () => runAndClose(() => onNavigate('attendance')),
      });
    }

    const examEntries: CommandEntry[] = snapshot.exams.map((ex, idx) => ({
      id: `exam:${ex.subjectCode || ex.subjectShort}:${ex.isoDate}:${idx}`,
      group: 'Exams & Academic',
      title: ex.subjectName || ex.subjectShort,
      subtitle: `${ex.examType || 'Exam'} · ${formatDateDdMmYyyy(ex.isoDate || ex.dateStr)}`,
      badge: 'Exam',
      searchText: `${ex.subjectName} ${ex.subjectShort} ${ex.examType} ${ex.subjectCode}`.toLowerCase(),
      icon: NAV_PAGE_META.datesheet.icon,
      onSelect: () => runAndClose(() => onNavigate('datesheet')),
    }));

    const assignmentEntries: CommandEntry[] = (
      snapshot.academic.assignments ?? []
    ).map((asgn, idx) => ({
      id: `asgn:${asgn.id || idx}`,
      group: 'Exams & Academic',
      title: asgn.title,
      subtitle: `${asgn.subjectShort} · ${asgn.status}`,
      badge: 'Assignment',
      searchText: `${asgn.title} ${asgn.subjectShort}`.toLowerCase(),
      icon: ClipboardCheck,
      onSelect: () => runAndClose(() => onNavigate('academic')),
    }));

    const noticeEntries: CommandEntry[] = snapshot.notices.map((n, idx) => ({
      id: `notice:${n.id || idx}`,
      group: 'Exams & Academic',
      title: n.title,
      subtitle: `${n.category || 'Notice'} · ${n.date}`,
      badge: 'Notice',
      searchText: `${n.title} ${n.category}`.toLowerCase(),
      icon: NAV_PAGE_META.events.icon,
      onSelect: () => runAndClose(() => onNavigate('events')),
    }));

    const actionEntries: CommandEntry[] = [
      {
        id: 'action:quick-sync',
        group: 'Actions',
        title: SYNC_MODES.quick.label,
        subtitle: SYNC_MODES.quick.description,
        searchText: 'run quick sync refresh portal attendance check',
        icon: SYNC_MODES.quick.icon,
        onSelect: () => runAndClose(onQuickSync),
      },
      {
        id: 'action:full-sync',
        group: 'Actions',
        title: SYNC_MODES.full.label,
        subtitle: SYNC_MODES.full.description,
        searchText: 'full sync rebuild refresh all data history',
        icon: SYNC_MODES.full.icon,
        onSelect: () => runAndClose(onFullSync),
      },
      {
        id: 'action:toggle-theme',
        group: 'Actions',
        title: 'Toggle Theme',
        subtitle: 'Switch Light, Dark, or System appearance',
        searchText: 'toggle theme dark light auto mode appearance',
        icon: Sun,
        onSelect: () => runAndClose(onToggleTheme),
      },
      {
        id: 'action:tour',
        group: 'Actions',
        title: 'Start Tour',
        subtitle: 'Open interactive feature walkthrough',
        searchText: 'start tour help walkthrough guide',
        icon: PlayCircle,
        onSelect: () => runAndClose(onOpenTour),
      },
      {
        id: 'action:privacy',
        group: 'Actions',
        title: 'Privacy & Legal',
        subtitle: 'Session security & data handling details',
        searchText: 'privacy legal security terms policy',
        icon: Info,
        onSelect: () => runAndClose(onOpenPrivacy),
      },
      {
        id: 'action:logout',
        group: 'Actions',
        title: 'Log out',
        subtitle: 'Clear local caches & end ERP session',
        searchText: 'log out logout sign out clear session',
        icon: LogOut,
        onSelect: () => runAndClose(onLogout),
      },
    ];

    return {
      pages,
      subjectEntries,
      examEntries,
      assignmentEntries,
      noticeEntries,
      actionEntries,
    };
  }, [
    snapshot,
    subjects,
    runAndClose,
    onNavigate,
    onQuickSync,
    onFullSync,
    onToggleTheme,
    onOpenTour,
    onOpenPrivacy,
    onLogout,
  ]);

  const { groupedResults, flatResults } = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hasQuery = tokens.length > 0;

    const pages = index.pages.filter((e) => matchesQuery(e.searchText, tokens));
    const matchedSubjects = index.subjectEntries
      .filter((e) => matchesQuery(e.searchText, tokens))
      .slice(0, hasQuery ? 6 : 5);
    const matchedExams = index.examEntries
      .filter((e) => matchesQuery(e.searchText, tokens))
      .slice(0, 5);
    const matchedAssignments = index.assignmentEntries
      .filter((e) => matchesQuery(e.searchText, tokens))
      .slice(0, 5);
    const matchedNotices = index.noticeEntries
      .filter((e) => matchesQuery(e.searchText, tokens))
      .slice(0, 5);
    const matchedActions = index.actionEntries.filter((e) =>
      matchesQuery(e.searchText, tokens),
    );

    const grouped: Record<CommandGroup, CommandEntry[]> = {
      Pages: pages,
      Subjects: matchedSubjects,
      'Exams & Academic': [
        ...matchedExams,
        ...matchedAssignments,
        ...matchedNotices,
      ],
      Actions: matchedActions,
    };

    const flat: CommandEntry[] = [];
    for (const group of GROUP_ORDER) {
      flat.push(...grouped[group]);
    }

    return { groupedResults: grouped, flatResults: flat };
  }, [index, query]);

  const safeIndex =
    flatResults.length > 0
      ? Math.min(highlightedIdx, flatResults.length - 1)
      : -1;
  const activeEntry = safeIndex >= 0 ? flatResults[safeIndex] : undefined;

  useEffect(() => {
    if (!activeEntry) return;
    itemRefs.current[activeEntry.id]?.scrollIntoView({ block: 'nearest' });
  }, [activeEntry]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (flatResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % flatResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx(
        (prev) => (prev - 1 + flatResults.length) % flatResults.length,
      );
    } else if (e.key === 'Enter' && document.activeElement === inputRef.current) {
      if (activeEntry) {
        e.preventDefault();
        activeEntry.onSelect();
      }
    }
  };

  let runningIndex = 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[10vh] px-4 bg-[var(--overlay-scrim)]"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Quick Jump command palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-[600px] rounded-[26px] border border-[var(--border-rule)] bg-[var(--bg-paper-solid)] shadow-2xl overflow-hidden flex flex-col max-h-[75dvh]"
      >
        {/* Search Input Row */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-rule)]">
          <Search
            className="h-4 w-4 shrink-0 text-[var(--brand-spine)]"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightedIdx(0);
            }}
            placeholder="Jump to pages, subjects, exams, notices, or actions…"
            aria-label="Search commands"
            aria-activedescendant={activeEntry ? `cmd-opt-${activeEntry.id}` : undefined}
            className="flex-1 min-w-0 bg-transparent text-[16px] lg:text-sm text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setHighlightedIdx(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-[var(--text-mute)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-inset)]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Jump"
            className="relative h-7 w-7 rounded-full flex items-center justify-center text-[var(--text-mute)] hover:text-[var(--text-ink)] hover:bg-[var(--bg-inset)] before:content-[''] before:absolute before:-inset-2"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto glass-scrollbar p-2.5 space-y-3">
          {flatResults.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-mute)]">
              No matching pages, subjects, exams, or actions for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            GROUP_ORDER.map((groupName) => {
              const items = groupedResults[groupName];
              if (items.length === 0) return null;

              return (
                <div key={groupName} className="space-y-1">
                  <div className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-mute)]">
                    {groupName}
                  </div>
                  <div className="space-y-0.5" role="listbox" aria-label={groupName}>
                    {items.map((item) => {
                      const itemIndex = runningIndex++;
                      const isActive = itemIndex === safeIndex;
                      const Icon = item.icon;

                      return (
                        <button
                          id={`cmd-opt-${item.id}`}
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[item.id] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setHighlightedIdx(itemIndex)}
                          onClick={item.onSelect}
                          className={`w-full rounded-2xl px-3 py-2 flex items-center gap-3 text-left transition-colors motion-reduce:transition-none ${
                            isActive
                              ? 'bg-[var(--brand-soft)] text-[var(--text-ink)] border border-[var(--brand-spine)]/30'
                              : 'border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-inset)]'
                          }`}
                        >
                          <span
                            className={`h-8 w-8 rounded-xl shrink-0 flex items-center justify-center ${
                              isActive
                                ? 'bg-[var(--brand-spine)] text-[#101218]'
                                : 'bg-[var(--bg-inset)] text-[var(--text-mute)]'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-[var(--text-ink)]">
                              {item.title}
                            </span>
                            {item.subtitle && (
                              <span className="block truncate text-[11px] text-[var(--text-mute)]">
                                {item.subtitle}
                              </span>
                            )}
                          </span>

                          {item.badge && (
                            <span className="tnum shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                              {item.badge}
                            </span>
                          )}

                          <ChevronRight
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActive
                                ? 'text-[var(--brand-spine)]'
                                : 'text-[var(--text-mute)]'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="shrink-0 px-4 py-2 border-t border-[var(--border-rule)] bg-[var(--bg-inset)]/50 flex items-center justify-between text-[11px] text-[var(--text-mute)]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded bg-[var(--bg-paper-solid)] border border-[var(--border-rule)] px-1.5 py-0.5 text-[10px] font-semibold">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded bg-[var(--bg-paper-solid)] border border-[var(--border-rule)] px-1.5 py-0.5 text-[10px] font-semibold inline-flex items-center">
                <CornerDownLeft className="h-2.5 w-2.5" />
              </kbd>
              Select
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded bg-[var(--bg-paper-solid)] border border-[var(--border-rule)] px-1.5 py-0.5 text-[10px] font-semibold">
              Esc
            </kbd>
            Close
          </span>
        </div>
      </div>
    </div>
  );
}

export function CommandPaletteModal({
  open,
  ...rest
}: CommandPaletteModalProps) {
  if (!open) return null;
  return <CommandPaletteContent {...rest} />;
}
