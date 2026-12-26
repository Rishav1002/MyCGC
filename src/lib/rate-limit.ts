import { redisIncrWindow } from '@/lib/redis';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
}

const globalRateStore = globalThis as typeof globalThis & {
  __myCgcRateBuckets?: Map<string, BucketEntry>;
  __myCgcWarnedNoRedis?: boolean;
};

function isPrivateIp(ip: string): boolean {
  const v = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!v) return true;
  if (v === '::1' || v === 'localhost') return true;
  if (v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80:')) return true;
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  const m = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/**
 * Resolves client IP safely from trusted proxy headers without blindly trusting
 * client-spoofable leftmost entries of `x-forwarded-for`.
 */
export function getClientIp(req: Request): string {
  const vercelIp = req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (vercelIp) return vercelIp;

  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const xffRaw = req.headers.get('x-forwarded-for');
  if (xffRaw) {
    const entries = xffRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = entries.length - 1; i >= 0; i--) {
      if (!isPrivateIp(entries[i])) {
        return entries[i];
      }
    }
    if (entries.length > 0) {
      return entries[entries.length - 1];
    }
  }

  return 'local';
}

function getMemoryStore(): Map<string, BucketEntry> {
  if (!globalRateStore.__myCgcRateBuckets) {
    globalRateStore.__myCgcRateBuckets = new Map<string, BucketEntry>();
  }
  return globalRateStore.__myCgcRateBuckets;
}

/**
 * Sliding-window rate limiter with Upstash Redis REST support and in-memory fallback.
 */
export async function checkRateLimit(options: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const { key, limit, windowSeconds } = options;

  // 1. Distributed Upstash Redis counter when configured
  const redisCount = await redisIncrWindow(`mycgc:rl:${key}`, windowSeconds);
  if (redisCount !== null) {
    const allowed = redisCount <= limit;
    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - redisCount),
      retryAfterSeconds: allowed ? 0 : windowSeconds,
    };
  }

  // 2. Per-instance in-memory sliding window fallback
  if (process.env.NODE_ENV === 'production' && !globalRateStore.__myCgcWarnedNoRedis) {
    globalRateStore.__myCgcWarnedNoRedis = true;
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        service: 'my-cgc-rate-limit',
        level: 'warn',
        message: 'Upstash Redis unavailable; falling back to per-instance in-memory rate limiter.',
      }),
    );
  }
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const store = getMemoryStore();

  // Opportunistic cleanup so long-lived dev/Node instances stay bounded
  if (store.size > 2000) {
    for (const [k, entry] of store.entries()) {
      if (!entry.timestamps.length || now - entry.timestamps[entry.timestamps.length - 1] > windowMs) {
        store.delete(k);
      }
    }
  }

  const entry = store.get(key) ?? { timestamps: [] };
  const active = entry.timestamps.filter((t) => now - t < windowMs);

  if (active.length >= limit) {
    const oldest = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    entry.timestamps = active;
    store.set(key, entry);
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(now);
  entry.timestamps = active;
  store.set(key, entry);

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - active.length),
    retryAfterSeconds: 0,
  };
}
