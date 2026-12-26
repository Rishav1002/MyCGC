/**
 * Lightweight Upstash Redis REST client (zero extra dependencies, Edge & Node compatible).
 * Returns null / no-op gracefully when neither UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
 * nor Vercel's KV_REST_API_URL / KV_REST_API_TOKEN are configured.
 */

function getUpstashConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)?.trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

export function isUpstashConfigured(): boolean {
  return getUpstashConfig() !== null;
}

const REDIS_TIMEOUT_MS = 2500;

async function runRedisCommand<T>(command: Array<string | number>): Promise<T | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: T };
    return data.result ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function redisGet(key: string): Promise<string | null> {
  return runRedisCommand<string>(['GET', key]);
}

export async function redisSetEx(key: string, ttlSeconds: number, value: string): Promise<boolean> {
  const res = await runRedisCommand<string>(['SET', key, value, 'EX', Math.max(1, Math.floor(ttlSeconds))]);
  return res === 'OK';
}

export async function redisDel(key: string): Promise<void> {
  await runRedisCommand<number>(['DEL', key]);
}

/**
 * Atomically increments a sliding/fixed window key and sets expiration on first hit.
 */
export async function redisIncrWindow(key: string, windowSeconds: number): Promise<number | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, Math.max(1, Math.floor(windowSeconds)), 'NX'],
      ]),
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ result?: number }>;
    const count = data?.[0]?.result;
    return typeof count === 'number' ? count : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
