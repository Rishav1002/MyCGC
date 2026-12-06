'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { Mail, MapPin, Phone } from 'lucide-react';
import {
  formatDateDdMmYyyy,
  formatProgram,
  formatSection,
  formatSemester,
  hasRealValue,
} from '@/lib/format';
import type { PortalSnapshot } from '@/types/portal';

export function ProfilePanel({ snapshot }: { snapshot: PortalSnapshot }) {
  const [profileTab, setProfileTab] = useState<'academic' | 'personal' | 'contact'>('academic');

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

  return (
    <div className="space-y-4">
      <div className="spine-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-4 min-w-0">
          {snapshot.identity.photoDataUrl ? (
            <div className="w-[72px] sm:w-[82px] aspect-[3/4] shrink-0 rounded-[18px] border border-[var(--border-rule)] bg-[var(--bg-inset)] overflow-hidden">
              <Image
                src={snapshot.identity.photoDataUrl}
                alt={snapshot.identity.name}
                width={82}
                height={110}
                unoptimized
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
          <div className="text-xs font-semibold text-[var(--brand-spine)]">Mentor</div>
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
  );
}
