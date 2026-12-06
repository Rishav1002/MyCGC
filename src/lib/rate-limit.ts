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
};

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
