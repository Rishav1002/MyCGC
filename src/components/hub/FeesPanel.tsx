'use client';

import { useEffect, useMemo, useState } from 'react';
import { formatDateDdMmYyyy, formatFeeType, formatSemester } from '@/lib/format';
import { CountUp } from '@/components/CountUp';
import type { PortalSnapshot } from '@/types/portal';

interface FeesPanelProps {
  snapshot: PortalSnapshot;
  animateKey?: number | string;
}

const formatInr = (n: number) => Math.round(n).toLocaleString('en-IN');

export function FeesPanel({ snapshot, animateKey }: FeesPanelProps) {
  const [feeTab, setFeeTab] = useState<'pending' | 'paid'>('pending');
  const [barMounted, setBarMounted] = useState(false);

  const feeStats = useMemo(() => {
    const pending = snapshot.fees.filter((f) => f.status === 'pending');
    const paid = snapshot.fees.filter((f) => f.status === 'paid');
    const pendingSum = pending.reduce((acc, f) => acc + f.amount, 0);
    const paidSum = paid.reduce((acc, f) => acc + f.amount, 0);
    const total = pendingSum + paidSum;
    const paidPct = total > 0 ? (paidSum / total) * 100 : 100;
    return { pending, paid, pendingSum, paidSum, total, paidPct };
  }, [snapshot.fees]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setBarMounted(true));
    return () => cancelAnimationFrame(raf);
  }, [animateKey]);

  const activeItems = feeTab === 'pending' ? feeStats.pending : feeStats.paid;
  const barScale =
    feeStats.paidPct <= 0
      ? 0
      : barMounted
        ? Math.min(1, feeStats.paidPct / 100)
        : 0;

  return (
    <div className="space-y-4">
      {/* Compact Smoked-Glass Wallet Hero Card */}
      <section className="glass-dark-card p-5 sm:p-6 text-white space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-medium text-[#9CA3B4]">Pending Balance</div>
            <div
              className="font-display text-3xl sm:text-4xl font-extrabold tnum leading-none"
              style={{
                color: feeStats.pendingSum > 0 ? '#FBBF24' : '#4ADE80',
              }}
            >
              <CountUp
                value={feeStats.pendingSum}
                prefix="₹"
                replayKey={animateKey ?? 'fees'}
                format={formatInr}
              />
            </div>
          </div>

          <div
            data-no-tab-swipe
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] border border-white/15 p-1 shrink-0"
          >
            <button
              type="button"
              onClick={() => setFeeTab('pending')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold tnum transition-colors ${
                feeTab === 'pending'
                  ? 'bg-[var(--brand-spine)] text-[#101218]'
                  : 'text-[#CBD1DF] hover:text-white'
              }`}
            >
              Due ({feeStats.pending.length})
            </button>
            <button
              type="button"
              onClick={() => setFeeTab('paid')}
              className={`rounded-full px-3 py-1.5 text-xs font-bold tnum transition-colors ${
                feeTab === 'paid'
                  ? 'bg-[var(--brand-spine)] text-[#101218]'
                  : 'text-[#CBD1DF] hover:text-white'
              }`}
            >
              Paid ({feeStats.paid.length})
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-[#CBD1DF] tnum">
          <span>
            Paid{' '}
            <strong className="text-white font-bold">
              <CountUp
                value={feeStats.paidSum}
                prefix="₹"
                replayKey={animateKey ?? 'fees'}
                format={formatInr}
              />
            </strong>{' '}
            of{' '}
            <CountUp
              value={feeStats.total}
              prefix="₹"
              replayKey={animateKey ?? 'fees'}
              format={formatInr}
            />
          </span>
          <span className="font-bold text-white">
            <CountUp
              value={feeStats.paidPct}
              decimals={1}
              suffix="%"
              replayKey={animateKey ?? 'fees'}
            />
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          {feeStats.paidPct > 0 && (
            <div
              className="bar-fill h-full rounded-full"
              style={{
                transform: `scaleX(${barScale})`,
                backgroundColor: '#4ADE80',
              }}
            />
          )}
        </div>
      </section>

      {/* Receipt Ledger Card */}
      <section className="spine-card overflow-hidden divide-y divide-[var(--border-rule)]">
        {activeItems.length === 0 ? (
          <div className="p-6 text-xs text-[var(--text-mute)]">
            {feeTab === 'pending' ? 'No pending fee items.' : 'No paid fee receipts.'}
          </div>
        ) : (
          activeItems.map((fee) => (
            <div key={fee.id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--text-ink)]">
                  {formatFeeType(fee.feeType)}
                </div>
                <div className="mt-0.5 tnum text-xs text-[var(--text-mute)]">
                  {fee.academicYear} · {formatSemester(fee.semester)}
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
      </section>
    </div>
  );
}
