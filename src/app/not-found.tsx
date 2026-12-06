import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg-ground)]">
      <div className="spine-card p-8 max-w-md w-full space-y-4">
        <div className="tnum text-3xl font-bold text-[var(--brand-spine)] font-display">
          404
        </div>
        <h2 className="text-lg font-bold text-[var(--text-ink)]">
          Page not found
        </h2>
        <p className="text-sm text-[var(--text-mute)]">
          The page you requested does not exist in My CGC.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-full bg-[var(--brand-spine)] px-5 py-2.5 text-sm font-semibold text-[#101218] hover:opacity-90 transition-opacity"
        >
          Return to Today
        </Link>
      </div>
    </div>
  );
}
