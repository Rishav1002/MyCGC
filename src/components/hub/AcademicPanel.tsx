'use client';

import { useMemo, useState } from 'react';
import { CalendarPlus, Clock, Search, X } from 'lucide-react';
import { formatDateDdMmYyyy } from '@/lib/format';
import type { PortalSnapshot } from '@/types/portal';

export function AcademicPanel({ snapshot }: { snapshot: PortalSnapshot }) {
  const [acadTab, setAcadTab] = useState<'syllabus' | 'assignments'>('syllabus');
  const [acadSearch, setAcadSearch] = useState<string>('');
  const [acadSearchOpen, setAcadSearchOpen] = useState<boolean>(false);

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

  const q = acadSearch.trim().toLowerCase();
  const filteredSubjects = q
    ? snapshot.academic.subjects.filter(
        (s) =>
          s.fullName.toLowerCase().includes(q) ||
          s.shortCode.toLowerCase().includes(q) ||
          s.courseCode.toLowerCase().includes(q),
      )
    : snapshot.academic.subjects;
  const filteredAssignments = q
    ? assignmentList.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.subjectShort.toLowerCase().includes(q) ||
          a.status.toLowerCase().includes(q),
      )
    : assignmentList;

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
              Assignments ({assignmentTotals.total})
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
            className={`spine-control h-9 w-9 !rounded-full flex items-center justify-center shrink-0 transition-colors ${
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
              type="text"
              value={acadSearch}
              onChange={(e) => setAcadSearch(e.target.value)}
              placeholder={
                acadTab === 'syllabus'
                  ? 'Search subjects or course codes…'
                  : 'Search assignments by subject or title…'
              }
              autoFocus
              aria-label="Search academic tab"
              className="w-full bg-transparent text-xs text-[var(--text-ink)] placeholder:text-[var(--text-mute)] focus:outline-none"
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

      {acadTab === 'syllabus' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredSubjects.length === 0 ? (
            <div className="spine-card p-6 text-xs text-[var(--text-mute)] md:col-span-2 text-center">
              No matching subjects found.
            </div>
          ) : (
            filteredSubjects.map((sub) => (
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
                  {sub.syllabusPct > 0 && (
                    <div
                      className="bar-fill h-full rounded-full"
                      style={{
                        transform: `scaleX(${Math.min(1, sub.syllabusPct / 100)})`,
                        backgroundColor: 'var(--status-safe-fill)',
                      }}
                    />
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {acadTab === 'assignments' &&
        (filteredAssignments.length === 0 ? (
          <div className="spine-card p-6 text-xs text-[var(--text-mute)] text-center">
            {q ? 'No matching assignments found.' : 'No assignments listed.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredAssignments.map((asg) => {
              const done = asg.status === 'Submitted';
              return (
                <div
                  key={asg.id}
                  className="spine-card p-4 sm:p-5 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-ink)]">
                        {asg.subjectShort}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {asg.marks && (
                          <span className="tnum rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-secondary)]">
                            Marks: {asg.marks}
                          </span>
                        )}
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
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
                    </div>
                    <h3 className="text-sm font-bold text-[var(--text-ink)] break-words leading-snug">
                      {asg.title}
                    </h3>
                  </div>

                  <div className="pt-3 border-t border-[var(--border-rule)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-mute)] tnum">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Assigned - {asg.assignedDate ? formatDateDdMmYyyy(asg.assignedDate) : '—'}
                      </span>
                    </span>
                    {asg.dueDate && (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>Due - {formatDateDdMmYyyy(asg.dueDate)}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
    </div>
  );
}
