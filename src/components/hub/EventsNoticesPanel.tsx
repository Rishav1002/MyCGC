'use client';

import { useMemo, useState } from 'react';
import { Clock, ExternalLink, FileText } from 'lucide-react';
import { detectSlashDateOrder, formatDateDdMmYyyy } from '@/lib/format';
import type { CampusEvent, EventCategory, PortalSnapshot } from '@/types/portal';

const CANONICAL_CATS: EventCategory[] = [
  'Placement',
  'Workshop',
  'Meeting',
  'Sports',
  'Event',
];

const SHORT_MONTHS_UPPER = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

const SHORT_MONTHS_TITLE = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function parseDdMmYyyy(ddmmyyyy: string): {
  isoKey: string;
  day: string;
  monthUpper: string;
  shortDate: string;
  headerLabel: string;
} | null {
  const m = ddmmyyyy.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const dt = new Date(yyyy, mm - 1, dd);
  if (Number.isNaN(dt.getTime())) return null;
  const weekday = WEEKDAYS[dt.getDay()];
  const dayStr = String(dd).padStart(2, '0');
  const monTitle = SHORT_MONTHS_TITLE[mm - 1];
  return {
    isoKey: `${yyyy}-${String(mm).padStart(2, '0')}-${dayStr}`,
    day: dayStr,
    monthUpper: SHORT_MONTHS_UPPER[mm - 1],
    shortDate: `${dayStr} ${monTitle}`,
    headerLabel: `${weekday}, ${dayStr} ${monTitle} ${yyyy}`,
  };
}

function formatTimeNice(raw: string): string {
  return raw
    .trim()
    .replace(/(\d)(AM|PM)\b/gi, '$1 $2')
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getCategoryBadgeClasses(cat: EventCategory): string {
  if (cat === 'Placement') {
    return 'text-[#15803D] bg-[#22C55E]/15 border-[#22C55E]/25 dark:text-[#4ADE80] dark:bg-[#4ADE80]/15 dark:border-[#4ADE80]/25';
  }
  if (cat === 'Workshop') {
    return 'text-[#2D46C9] bg-[#2D46C9]/10 border-[#2D46C9]/20 dark:text-[#6F8BFF] dark:bg-[#6F8BFF]/15 dark:border-[#6F8BFF]/25';
  }
  return 'bg-[var(--bg-inset)] border-[var(--border-rule)] text-[var(--text-secondary)]';
}

interface EnhancedEvent {
  event: CampusEvent;
  fromDmy: string;
  toDmy: string;
  fromParsed: ReturnType<typeof parseDdMmYyyy>;
  toParsed: ReturnType<typeof parseDdMmYyyy>;
  dayOfRun?: { day: number; total: number };
}

export function EventsNoticesPanel({ snapshot }: { snapshot: PortalSnapshot }) {
  const [activeTab, setActiveTab] = useState<'events' | 'notices'>('events');
  const [eventCat, setEventCat] = useState<string>('All');

  const eventDateOrder = useMemo(
    () =>
      detectSlashDateOrder(
        snapshot.events.flatMap((ev) => [ev.fromDate, ev.toDate]),
      ),
    [snapshot.events],
  );

  const availableCategories = useMemo(() => {
    const present = new Set(snapshot.events.map((e) => e.category));
    const ordered = CANONICAL_CATS.filter((c) => present.has(c));
    return ['All', ...ordered];
  }, [snapshot.events]);

  const enhancedEvents = useMemo<EnhancedEvent[]>(() => {
    const normalized = snapshot.events.map((event) => {
      const fromDmy = formatDateDdMmYyyy(event.fromDate, eventDateOrder);
      const toDmy = formatDateDdMmYyyy(event.toDate, eventDateOrder);
      return {
        event,
        fromDmy,
        toDmy,
        fromParsed: parseDdMmYyyy(fromDmy),
        toParsed: parseDdMmYyyy(toDmy),
      };
    });

    normalized.sort((a, b) => {
      const ka = a.fromParsed?.isoKey ?? a.fromDmy;
      const kb = b.fromParsed?.isoKey ?? b.fromDmy;
      if (ka !== kb) return ka.localeCompare(kb);
      return a.event.startTime.localeCompare(b.event.startTime);
    });

    // Detect repeated multi-day event titles (e.g. Winter School across 5 days)
    const datesByTitle = new Map<string, string[]>();
    for (const item of normalized) {
      const tKey = item.event.title.trim().toLowerCase();
      const dKey = item.fromParsed?.isoKey ?? item.fromDmy;
      if (!tKey || !dKey) continue;
      const list = datesByTitle.get(tKey) ?? [];
      if (!list.includes(dKey)) list.push(dKey);
      datesByTitle.set(tKey, list);
    }

    return normalized.map((item) => {
      const tKey = item.event.title.trim().toLowerCase();
      const dKey = item.fromParsed?.isoKey ?? item.fromDmy;
      const uniqueDates = datesByTitle.get(tKey) ?? [];
      if (uniqueDates.length > 1) {
        const dayIdx = uniqueDates.indexOf(dKey);
        if (dayIdx >= 0) {
          return {
            ...item,
            dayOfRun: { day: dayIdx + 1, total: uniqueDates.length },
          };
        }
      }
      return item;
    });
  }, [snapshot.events, eventDateOrder]);

  const effectiveCat = availableCategories.includes(eventCat) ? eventCat : 'All';

  const dateGroups = useMemo(() => {
    const filtered =
      effectiveCat === 'All'
        ? enhancedEvents
        : enhancedEvents.filter((item) => item.event.category === effectiveCat);

    const groups = new Map<
      string,
      { key: string; headerLabel: string; items: EnhancedEvent[] }
    >();
    for (const item of filtered) {
      const key = item.fromParsed?.isoKey ?? item.fromDmy ?? 'unknown';
      const headerLabel = item.fromParsed?.headerLabel ?? (item.fromDmy || 'Upcoming');
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { key, headerLabel, items: [item] });
      }
    }
    return Array.from(groups.values());
  }, [enhancedEvents, effectiveCat]);

  return (
    <div className="space-y-4">
      {/* Segmented Switch + Optional Category Pills */}
      <div className="space-y-3">
        <div
          data-no-tab-swipe
          className="inline-flex items-center gap-1 bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded-full p-1"
        >
          <button
            type="button"
            onClick={() => setActiveTab('events')}
            className={`rounded-full px-4 py-1.5 text-xs transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'events'
                ? 'bg-[var(--brand-spine)] text-[#101218] font-bold'
                : 'text-[var(--text-secondary)] font-semibold hover:text-[var(--text-ink)]'
            }`}
          >
            Events ({snapshot.events.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notices')}
            className={`rounded-full px-4 py-1.5 text-xs transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'notices'
                ? 'bg-[var(--brand-spine)] text-[#101218] font-bold'
                : 'text-[var(--text-secondary)] font-semibold hover:text-[var(--text-ink)]'
            }`}
          >
            Notices ({snapshot.notices.length})
          </button>
        </div>

        {activeTab === 'events' && availableCategories.length > 2 && (
          <div
            data-no-tab-swipe
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
          >
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setEventCat(cat)}
                className={`shrink-0 h-8 rounded-full px-3.5 text-xs font-semibold border transition-colors cursor-pointer ${
                  effectiveCat === cat
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-spine)] border-[#F08A38]/40 font-bold'
                    : 'bg-[var(--bg-inset)] text-[var(--text-secondary)] border-[var(--border-rule)] hover:text-[var(--text-ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Events Tab — Option 3A Date-Badge Timeline Cards */}
      {activeTab === 'events' &&
        (dateGroups.length === 0 ? (
          <div className="spine-card p-8 text-center space-y-1.5">
            <div className="text-sm font-bold text-[var(--text-ink)]">
              No {effectiveCat === 'All' ? '' : `${effectiveCat} `}Events
            </div>
            <p className="text-xs text-[var(--text-mute)]">
              {effectiveCat === 'All'
                ? 'Campus events from CGC ERP will appear here.'
                : `No ${effectiveCat.toLowerCase()} events are currently scheduled.`}
            </p>
          </div>
        ) : (
          <div className={dateGroups.length > 1 ? 'columns-1 lg:columns-2 gap-4' : 'space-y-4'}>
            {dateGroups.map((group) => (
              <section
                key={group.key}
                className="break-inside-avoid break-inside-avoid-column inline-block w-full align-top mb-4 space-y-2.5"
              >
                <div className="flex items-center gap-2 px-1 mb-2">
                  <h3 className="text-[11px] font-extrabold uppercase tracking-[0.07em] text-[var(--text-mute)] shrink-0">
                    {group.headerLabel}
                  </h3>
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden="true" />
                </div>

                <div className="space-y-2.5">
                  {group.items.map(({ event: ev, fromDmy, toDmy, fromParsed, toParsed, dayOfRun }) => {
                    const startPretty = formatTimeNice(ev.startTime);
                    const endPretty = formatTimeNice(ev.endTime);
                    const sameDay = !toDmy || fromDmy === toDmy;
                    const timeLabel = sameDay
                      ? startPretty && endPretty
                        ? `${startPretty} – ${endPretty}`
                        : startPretty || endPretty || 'All day'
                      : `${fromParsed?.shortDate ?? fromDmy}${startPretty ? ` ${startPretty}` : ''} – ${toParsed?.shortDate ?? toDmy}${endPretty ? ` ${endPretty}` : ''}`;

                    return (
                      <article
                        key={ev.id}
                        className="spine-card p-3.5 flex items-start gap-3"
                      >
                        <div className="shrink-0 w-12 py-2 rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex flex-col items-center justify-center">
                          <span className="font-display text-[17px] font-extrabold leading-none tnum text-[var(--text-ink)]">
                            {fromParsed?.day ?? '--'}
                          </span>
                          <span className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--brand-spine)] mt-1">
                            {fromParsed?.monthUpper ?? 'DATE'}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-[13.5px] font-bold leading-snug text-[var(--text-ink)] break-words">
                              {ev.title}
                            </h4>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${getCategoryBadgeClasses(
                                ev.category,
                              )}`}
                            >
                              {ev.category}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11.5px] text-[var(--text-mute)] tnum">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{timeLabel}</span>
                            </span>
                            {dayOfRun && (
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-spine)]">
                                Day {dayOfRun.day} of {dayOfRun.total}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ))}

      {/* Notices Tab */}
      {activeTab === 'notices' &&
        (snapshot.notices.length === 0 ? (
          <div className="spine-card p-8 text-center flex flex-col items-center gap-2">
            <div className="h-10 w-10 rounded-2xl bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-mute)]">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="text-sm font-bold text-[var(--text-ink)]">
              No Official Notices
            </div>
            <p className="text-xs text-[var(--text-mute)]">
              Circulars and official announcements from CGC ERP will appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            {snapshot.notices.map((n) => {
              const safeHref = safeExternalUrl(n.downloadUrl);
              return (
                <article key={n.id} className="spine-card p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <h3 className="text-[13.5px] font-bold leading-snug text-[var(--text-ink)] break-words">
                      {n.title}
                    </h3>
                    {n.category && (
                      <span className="shrink-0 rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--text-secondary)]">
                        {n.category}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-mute)] tnum">
                    <span>{formatDateDdMmYyyy(n.date)}</span>
                    {safeHref && (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--brand-spine)] hover:underline"
                      >
                        <span>View</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ))}
    </div>
  );
}
