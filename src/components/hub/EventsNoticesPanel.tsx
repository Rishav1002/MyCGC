'use client';

import { useMemo, useState } from 'react';
import { formatDateDdMmYyyy } from '@/lib/format';
import type { PortalSnapshot } from '@/types/portal';

const EVENT_CATS = ['All', 'Notices', 'Placement', 'Workshop', 'Meeting', 'Sports'] as const;

export function EventsNoticesPanel({ snapshot }: { snapshot: PortalSnapshot }) {
  const [eventCat, setEventCat] = useState<string>('All');

  const filteredEvents = useMemo(() => {
    if (eventCat === 'All') return snapshot.events;
    return snapshot.events.filter((e) => e.category === eventCat);
  }, [snapshot.events, eventCat]);

  return (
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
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
            className={`spine-card self-start p-5 space-y-2.5 ${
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
  );
}
