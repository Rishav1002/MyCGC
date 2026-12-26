'use client';

import { useMemo, useState } from 'react';
import { CalendarPlus, ChevronDown, Clock, Search, User, X } from 'lucide-react';
import {
  getSemesterNumber,
  isBetterFacultyName,
  isFullFacultyName,
  normalizeSemesterLabel,
  sanitizeFacultyName,
} from '@/lib/attendance-math';
import { detectSlashDateOrder, formatDateDdMmYyyy } from '@/lib/format';
import type {
  AcademicSubjectHub,
  AssignmentItem,
  PortalSnapshot,
} from '@/types/portal';

function groupBySemesterDesc<T>(
  items: T[],
  getSem: (item: T) => string,
  fallbackSem: string,
): Array<{ semester: string; items: T[] }> {
  const map = new Map<string, { semester: string; items: T[] }>();
  for (const item of items) {
    const sem =
      normalizeSemesterLabel(getSem(item)) || fallbackSem || 'Current Sem';
    const key = sem.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(key, { semester: sem, items: [item] });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => getSemesterNumber(b.semester) - getSemesterNumber(a.semester),
  );
}

export function AcademicPanel({ snapshot }: { snapshot: PortalSnapshot }) {
  const [acadTab, setAcadTab] = useState<'syllabus' | 'assignments'>('syllabus');
  const [acadSearch, setAcadSearch] = useState<string>('');
  const [acadSearchOpen, setAcadSearchOpen] = useState<boolean>(false);
  const [selectedSemester, setSelectedSemester] = useState<string>('');

  const defaultSem =
    normalizeSemesterLabel(snapshot.identity.semester) || 'Current Sem';

  // Verified courseCode/shortCode -> highest semester number mapping from results & archives
  const codeToSemesterMap = useMemo(() => {
    const best = new Map<string, { sem: string; num: number }>();
    const record = (rawCode: string | undefined, rawSem: string | undefined) => {
      const code = (rawCode || '').trim().toUpperCase();
      const sem = normalizeSemesterLabel(rawSem);
      if (!code || !sem) return;
      const num = getSemesterNumber(sem);
      const existing = best.get(code);
      if (!existing || num > existing.num) {
        best.set(code, { sem, num });
      }
    };

    for (const grp of snapshot.results ?? []) {
      for (const s of grp.subjects) {
        record(s.subjectCode, grp.semester);
        record(s.shortCode, grp.semester);
      }
    }
    for (const fr of snapshot.finalResults ?? []) {
      for (const s of fr.subjects) {
        record(s.subjectCode, fr.semester);
      }
    }
    for (const arch of Object.values(snapshot.semesterArchives ?? {})) {
      for (const s of arch.academicSubjects ?? []) {
        record(s.courseCode, arch.semester);
        record(s.shortCode, arch.semester);
      }
      for (const grp of arch.results ?? []) {
        for (const s of grp.subjects) {
          record(s.subjectCode, grp.semester || arch.semester);
          record(s.shortCode, grp.semester || arch.semester);
        }
      }
      for (const fr of arch.finalResults ?? []) {
        for (const s of fr.subjects) {
          record(s.subjectCode, fr.semester || arch.semester);
        }
      }
    }

    const out = new Map<string, string>();
    for (const [k, v] of best.entries()) {
      out.set(k, v.sem);
    }
    return out;
  }, [snapshot.results, snapshot.finalResults, snapshot.semesterArchives]);

  const subjectSemMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of snapshot.academic.subjects) {
      const resolved =
        normalizeSemesterLabel(s.semester) ||
        codeToSemesterMap.get(s.courseCode.trim().toUpperCase()) ||
        codeToSemesterMap.get(s.shortCode.trim().toUpperCase()) ||
        defaultSem;
      map.set(s.shortCode.trim().toUpperCase(), resolved);
      map.set(s.courseCode.trim().toUpperCase(), resolved);
    }
    return map;
  }, [snapshot.academic.subjects, codeToSemesterMap, defaultSem]);

  const assignmentDateOrder = useMemo(
    () =>
      detectSlashDateOrder(
        (snapshot.academic.assignments ?? []).flatMap((a) => [
          a.assignedDate,
          a.dueDate,
        ]),
      ),
    [snapshot.academic.assignments],
  );

  const assignmentList = useMemo(() => {
    const raw = snapshot.academic.assignments ?? [];
    const seen = new Set<string>();
    return raw.filter((asg) => {
      const key = `${asg.subjectShort}|${asg.title}|${asg.description ?? ''}|${asg.dueDate}`
        .trim()
        .toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [snapshot.academic.assignments]);

  // Multi-source client-side faculty fallback so cached snapshots also show full names
  const facultyLookup = useMemo(() => {
    const map = new Map<string, string>();
    const absorb = (rawKey: string | undefined, rawFac: string | undefined) => {
      const key = (rawKey || '').trim().toUpperCase();
      const fac = sanitizeFacultyName(rawFac);
      if (!key || !fac) return;
      if (isBetterFacultyName(fac, map.get(key))) {
        map.set(key, fac);
      }
    };
    const absorbRecord = (rec?: Record<string, string>) => {
      if (!rec) return;
      for (const [k, v] of Object.entries(rec)) absorb(k, v);
    };

    absorbRecord(snapshot.facultyBySubject);
    for (const s of snapshot.academic.subjects) {
      absorb(s.shortCode, s.faculty);
      absorb(s.courseCode, s.faculty);
      absorb(s.fullName, s.faculty);
    }
    for (const slot of snapshot.weeklyRoutine) {
      absorb(slot.subjectShort, slot.faculty);
      absorb(slot.subjectName, slot.faculty);
    }
    for (const arch of Object.values(snapshot.semesterArchives ?? {})) {
      absorbRecord(arch.facultyBySubject);
      for (const s of arch.academicSubjects ?? []) {
        absorb(s.shortCode, s.faculty);
        absorb(s.courseCode, s.faculty);
        absorb(s.fullName, s.faculty);
      }
      for (const slot of arch.weeklyRoutine) {
        absorb(slot.subjectShort, slot.faculty);
      }
    }
    for (const asg of assignmentList) {
      absorb(asg.subjectShort, asg.faculty);
    }
    return map;
  }, [snapshot.facultyBySubject, snapshot.academic.subjects, snapshot.weeklyRoutine, snapshot.semesterArchives, assignmentList]);

  const resolveFaculty = (
    shortCode: string,
    courseCode?: string,
    explicit?: string,
    fullName?: string,
  ): string => {
    const cleanExp = sanitizeFacultyName(explicit);
    const fromMap =
      (courseCode ? facultyLookup.get(courseCode.trim().toUpperCase()) : undefined) ||
      facultyLookup.get(shortCode.trim().toUpperCase()) ||
      (fullName ? facultyLookup.get(fullName.trim().toUpperCase()) : undefined) ||
      '';
    if (cleanExp && isFullFacultyName(cleanExp)) {
      return fromMap && isBetterFacultyName(fromMap, cleanExp) ? fromMap : cleanExp;
    }
    return fromMap || cleanExp || '';
  };

  const q = acadSearch.trim().toLowerCase();
  const filteredSubjects = useMemo(
    () =>
      q
        ? snapshot.academic.subjects.filter(
            (s) =>
              s.fullName.toLowerCase().includes(q) ||
              s.shortCode.toLowerCase().includes(q) ||
              s.courseCode.toLowerCase().includes(q) ||
              (s.faculty ?? '').toLowerCase().includes(q),
          )
        : snapshot.academic.subjects,
    [snapshot.academic.subjects, q],
  );

  const filteredAssignments = useMemo(
    () =>
      q
        ? assignmentList.filter((a) => {
            const cleanExp = sanitizeFacultyName(a.faculty);
            const fromMap = facultyLookup.get(a.subjectShort.trim().toUpperCase()) || '';
            const fac =
              cleanExp && isFullFacultyName(cleanExp)
                ? fromMap && isBetterFacultyName(fromMap, cleanExp)
                  ? fromMap
                  : cleanExp
                : fromMap || cleanExp || '';
            return (
              a.title.toLowerCase().includes(q) ||
              (a.description ?? '').toLowerCase().includes(q) ||
              a.subjectShort.toLowerCase().includes(q) ||
              a.status.toLowerCase().includes(q) ||
              fac.toLowerCase().includes(q)
            );
          })
        : assignmentList,
    [assignmentList, q, facultyLookup],
  );

  const subjectGroups = useMemo(
    () =>
      groupBySemesterDesc<AcademicSubjectHub>(
        filteredSubjects,
        (s) =>
          s.semester ||
          codeToSemesterMap.get(s.courseCode.trim().toUpperCase()) ||
          codeToSemesterMap.get(s.shortCode.trim().toUpperCase()) ||
          '',
        defaultSem,
      ),
    [filteredSubjects, codeToSemesterMap, defaultSem],
  );

  const assignmentGroups = useMemo(
    () =>
      groupBySemesterDesc<AssignmentItem>(
        filteredAssignments,
        (a) =>
          a.semester ||
          subjectSemMap.get(a.subjectShort.trim().toUpperCase()) ||
          codeToSemesterMap.get(a.subjectShort.trim().toUpperCase()) ||
          '',
        defaultSem,
      ),
    [filteredAssignments, subjectSemMap, codeToSemesterMap, defaultSem],
  );

  const availableSemesters = useMemo(() => {
    const map = new Map<string, string>();
    const addSem = (raw: string | undefined) => {
      const sem = normalizeSemesterLabel(raw) || defaultSem;
      const key = sem.toLowerCase();
      if (!map.has(key)) map.set(key, sem);
    };
    for (const s of snapshot.academic.subjects) {
      addSem(
        s.semester ||
          codeToSemesterMap.get(s.courseCode.trim().toUpperCase()) ||
          codeToSemesterMap.get(s.shortCode.trim().toUpperCase()) ||
          '',
      );
    }
    for (const a of assignmentList) {
      addSem(
        a.semester ||
          subjectSemMap.get(a.subjectShort.trim().toUpperCase()) ||
          codeToSemesterMap.get(a.subjectShort.trim().toUpperCase()) ||
          '',
      );
    }
    return Array.from(map.values()).sort(
      (a, b) => getSemesterNumber(b) - getSemesterNumber(a),
    );
  }, [
    snapshot.academic.subjects,
    assignmentList,
    codeToSemesterMap,
    subjectSemMap,
    defaultSem,
  ]);

  const effectiveSemester = useMemo(() => {
    if (selectedSemester === 'ALL') return 'ALL';
    if (selectedSemester && availableSemesters.includes(selectedSemester)) {
      return selectedSemester;
    }
    return availableSemesters[0] ?? defaultSem;
  }, [selectedSemester, availableSemesters, defaultSem]);

  const visibleSubjectGroups = useMemo(() => {
    if (effectiveSemester === 'ALL') return subjectGroups;
    const target = effectiveSemester.toLowerCase();
    return subjectGroups.filter((g) => g.semester.toLowerCase() === target);
  }, [subjectGroups, effectiveSemester]);

  const visibleAssignmentGroups = useMemo(() => {
    if (effectiveSemester === 'ALL') return assignmentGroups;
    const target = effectiveSemester.toLowerCase();
    return assignmentGroups.filter((g) => g.semester.toLowerCase() === target);
  }, [assignmentGroups, effectiveSemester]);

  const visibleItemCount = useMemo(() => {
    const groups = acadTab === 'syllabus' ? visibleSubjectGroups : visibleAssignmentGroups;
    return groups.reduce((sum, g) => sum + g.items.length, 0);
  }, [acadTab, visibleSubjectGroups, visibleAssignmentGroups]);

  const semesterTriggerLabel =
    effectiveSemester === 'ALL' ? 'All Semesters' : effectiveSemester;

  const renderSubjectCard = (semKey: string, sub: AcademicSubjectHub) => {
    const resolvedFaculty = resolveFaculty(
      sub.shortCode,
      sub.courseCode,
      sub.faculty,
      sub.fullName,
    );
    const highCompletion = sub.syllabusPct >= 75;
    return (
      <div
        key={`${semKey}-${sub.shortCode}-${sub.courseCode}`}
        className="spine-card p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold uppercase tracking-tight text-[var(--text-ink)] break-words leading-snug">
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
            {resolvedFaculty && (
              <div className="flex items-center gap-1.5 mt-2 text-[12px] font-medium text-[var(--text-secondary)]">
                <User
                  className="h-3.5 w-3.5 shrink-0 text-[var(--text-mute)]"
                  aria-hidden="true"
                />
                <span className="truncate">{resolvedFaculty}</span>
              </div>
            )}
          </div>
          <span
            className={`tnum text-sm font-bold shrink-0 ${
              highCompletion
                ? 'text-[#15803D] dark:text-[#4ADE80]'
                : 'text-[var(--text-ink)]'
            }`}
          >
            {sub.syllabusPct}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
          {sub.syllabusPct > 0 && (
            <div
              className="bar-fill h-full rounded-full bg-[#22C55E] dark:bg-[#4ADE80]"
              style={{
                transform: `scaleX(${Math.min(1, sub.syllabusPct / 100)})`,
              }}
            />
          )}
        </div>
      </div>
    );
  };

  const renderAssignmentCard = (asg: AssignmentItem) => {
    const done = asg.status === 'Submitted';
    const resolvedFaculty = resolveFaculty(asg.subjectShort, undefined, asg.faculty);
    const normalizeDescCompare = (raw: string): string =>
      raw
        .trim()
        .toLowerCase()
        .replace(/\b(?:dr|mr|ms|mrs|prof|er)\.?\s+/g, '')
        .replace(/[-_–—]+/g, ' ')
        .replace(/[^a-z0-9\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    const trimmedDesc = (asg.description ?? '').trim();
    const normDesc = trimmedDesc ? normalizeDescCompare(trimmedDesc) : '';
    const normTitle = normalizeDescCompare(asg.title);
    const normResolvedFac = resolvedFaculty ? normalizeDescCompare(resolvedFaculty) : '';
    const normAsgFac = asg.faculty ? normalizeDescCompare(asg.faculty) : '';
    const matchesFaculty = (target: string): boolean => {
      if (!target) return false;
      if (normDesc === target) return true;
      return (
        normDesc.length >= 5 &&
        target.length >= 5 &&
        (normDesc.includes(target) || target.includes(normDesc))
      );
    };
    const hasDistinctDesc = Boolean(
      trimmedDesc &&
        /[A-Za-z]/.test(trimmedDesc) &&
        normDesc !== normTitle &&
        !/^(?:dr|mr|ms|mrs|prof|er)\.?\s+[a-z]+(?:\s+[a-z]+){0,3}$/i.test(trimmedDesc) &&
        !matchesFaculty(normResolvedFac) &&
        !matchesFaculty(normAsgFac),
    );
    return (
      <div
        key={asg.id}
        className="spine-card p-4 flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold bg-[var(--brand-soft)] text-[var(--brand-spine)] border border-[#F08A38]/30 shrink-0">
            {asg.subjectShort}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {asg.marks && (
              <span className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold tnum bg-[var(--bg-paper-solid)] text-[var(--text-secondary)] border border-[var(--border-rule)]">
                Marks: {asg.marks}
              </span>
            )}
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold border ${
                done
                  ? 'text-[#15803D] bg-[#22C55E]/15 border-[#22C55E]/25 dark:text-[#4ADE80] dark:bg-[#4ADE80]/15 dark:border-[#4ADE80]/25'
                  : 'text-[#B45309] bg-[#F59E0B]/15 border-[#F59E0B]/25 dark:text-[#FBBF24] dark:bg-[#FBBF24]/15 dark:border-[#FBBF24]/25'
              }`}
            >
              {asg.status}
            </span>
          </div>
        </div>

        <div className="min-w-0">
          <h3 className="text-[14px] font-bold leading-snug text-[var(--text-ink)] break-words">
            {asg.title}
          </h3>
          {hasDistinctDesc && (
            <p className="text-[12px] leading-snug text-[var(--text-mute)] mt-1 break-words">
              {asg.description}
            </p>
          )}
        </div>

        {resolvedFaculty && (
          <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-mute)] min-w-0">
            <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{resolvedFaculty}</span>
          </div>
        )}

        <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-mute)] tnum">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <CalendarPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Assigned - {asg.assignedDate ? formatDateDdMmYyyy(asg.assignedDate, assignmentDateOrder) : '—'}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] shrink-0">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Due - {asg.dueDate ? formatDateDdMmYyyy(asg.dueDate, assignmentDateOrder) : '—'}</span>
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="spine-card p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2.5">
          <div
            data-no-tab-swipe
            className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-1"
          >
            <button
              type="button"
              onClick={() => setAcadTab('syllabus')}
              className={`spine-seg-btn !px-3.5 !py-1.5 whitespace-nowrap !text-xs !font-bold ${
                acadTab === 'syllabus' ? 'active' : ''
              }`}
            >
              Syllabus
            </button>
            <button
              type="button"
              onClick={() => setAcadTab('assignments')}
              className={`spine-seg-btn !px-3.5 !py-1.5 whitespace-nowrap !text-xs !font-bold ${
                acadTab === 'assignments' ? 'active' : ''
              }`}
            >
              Assignments
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setAcadSearchOpen((v) => {
                if (v) setAcadSearch('');
                return !v;
              });
            }}
            aria-label={acadSearchOpen ? 'Close search' : 'Search syllabus and assignments'}
            className={`spine-control h-9 w-9 !rounded-full flex items-center justify-center shrink-0 transition-colors touch-manipulation ${
              acadSearchOpen || acadSearch
                ? 'bg-[var(--brand-soft)] text-[var(--brand-spine)] border-[var(--brand-spine)]/40'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-ink)]'
            }`}
          >
            {acadSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
          </button>
        </div>

        {acadSearchOpen && (
          <div className="spine-inset border border-[var(--border-rule)] flex items-center gap-2 px-3 py-2">
            <Search className="h-3.5 w-3.5 text-[var(--text-mute)] shrink-0" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              value={acadSearch}
              onChange={(e) => setAcadSearch(e.target.value)}
              placeholder={
                acadTab === 'syllabus'
                  ? 'Search subjects or course codes…'
                  : 'Search assignments by subject or title…'
              }
              autoFocus
              aria-label="Search academic tab"
              className="w-full min-w-0 bg-transparent text-[16px] leading-5 lg:text-xs text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
            />
            {acadSearch && (
              <button
                type="button"
                onClick={() => setAcadSearch('')}
                aria-label="Clear search"
                className="text-[var(--text-mute)] hover:text-[var(--text-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Shared native semester dropdown row (Syllabus & Assignments) */}
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="relative inline-flex items-center" data-no-tab-swipe>
          <select
            value={effectiveSemester}
            onChange={(e) => setSelectedSemester(e.target.value)}
            aria-label="Filter by semester"
            className="rounded-full h-9 appearance-none bg-[var(--bg-inset)] border border-[var(--border-rule)] pl-3.5 pr-8 text-xs font-bold text-[var(--text-ink)] tnum cursor-pointer transition-colors hover:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[#F08A38]/40 focus:border-[#F08A38]"
          >
            {availableSemesters.map((sem) => (
              <option key={sem} value={sem}>
                {sem}
              </option>
            ))}
            <option value="ALL">All Semesters</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--text-mute)]" />
        </div>

        <span className="tnum text-[11px] font-semibold text-[var(--text-mute)]">
          {visibleItemCount}{' '}
          {acadTab === 'syllabus'
            ? visibleItemCount === 1
              ? 'subject'
              : 'subjects'
            : visibleItemCount === 1
              ? 'assignment'
              : 'assignments'}
        </span>
      </div>

      {acadTab === 'syllabus' &&
        (visibleSubjectGroups.length === 0 ? (
          <div className="spine-card p-6 text-xs text-[var(--text-mute)] text-center">
            {q
              ? 'No matching subjects found.'
              : `No subjects listed for ${semesterTriggerLabel}.`}
          </div>
        ) : effectiveSemester === 'ALL' ? (
          <div className="space-y-5">
            {visibleSubjectGroups.map((group) => (
              <section key={group.semester} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-secondary)]">
                    {group.semester}
                  </h3>
                  <span className="tnum text-[11px] font-semibold text-[var(--text-mute)]">
                    {group.items.length}{' '}
                    {group.items.length === 1 ? 'subject' : 'subjects'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {group.items.map((sub) => renderSubjectCard(group.semester, sub))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {visibleSubjectGroups[0].items.map((sub) =>
              renderSubjectCard(visibleSubjectGroups[0].semester, sub),
            )}
          </div>
        ))}

      {acadTab === 'assignments' &&
        (visibleAssignmentGroups.length === 0 ? (
          <div className="spine-card p-6 text-xs text-[var(--text-mute)] text-center">
            {q
              ? 'No matching assignments found.'
              : effectiveSemester === 'ALL'
                ? 'No assignments listed.'
                : `No assignments listed for ${semesterTriggerLabel}.`}
          </div>
        ) : effectiveSemester === 'ALL' ? (
          <div className="space-y-5">
            {visibleAssignmentGroups.map((group) => (
              <section key={group.semester} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-secondary)]">
                    {group.semester}
                  </h3>
                  <span className="tnum text-[11px] font-semibold text-[var(--text-mute)]">
                    {group.items.length}{' '}
                    {group.items.length === 1 ? 'assignment' : 'assignments'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
                  {group.items.map((asg) => renderAssignmentCard(asg))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
            {visibleAssignmentGroups[0].items.map((asg) =>
              renderAssignmentCard(asg),
            )}
          </div>
        ))}
    </div>
  );
}
