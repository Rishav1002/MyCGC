import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { NextResponse } from 'next/server';
import type { SerializedCookie } from '@/lib/erp/client';
import { logErpEvent } from '@/lib/erp/telemetry';
import { isUpstashConfigured, redisDel, redisGetResult, redisSetEx } from '@/lib/redis';

export class SessionStoreUnavailableError extends Error {
  status = 503;
  constructor(message = 'Session service is temporarily unavailable. Please retry shortly.') {
    super(message);
    this.name = 'SessionStoreUnavailableError';
  }
}

export const SESSION_COOKIE_NAME = 'my_cgc_session';
const LEGACY_SESSION_COOKIE_NAME = 'cgc_mate_session';
const PLACEHOLDER_SECRET = 'replace-with-a-random-32-byte-secret';
const REMEMBER_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const MAX_SESSION_AGE_MS = REMEMBER_TTL_SECONDS * 1000;
const EPHEMERAL_TTL_SECONDS = 24 * 60 * 60; // 24 hours max for session-only cookie
const REDIS_SESSION_PREFIX = 'mycgc:sess:v2:';

export const NO_STORE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface PortalSessionData {
  studentId: string;
  password: string;
  cookies: SerializedCookie[];
  issuedAt: number;
  remember: boolean;
  sessionId?: string;
}

const globalForKey = globalThis as typeof globalThis & {
  __myCgcSessionKey?: Buffer;
};

function getSessionKey(): Buffer {
  if (globalForKey.__myCgcSessionKey) {
    return globalForKey.__myCgcSessionKey;
  }

  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret !== PLACEHOLDER_SECRET && envSecret.length >= 32) {
    const derived = Buffer.from(
      hkdfSync(
        'sha256',
        Buffer.from(envSecret, 'utf8'),
        Buffer.from('my-cgc-session-salt-v2', 'utf8'),
        Buffer.from('my-cgc-aes-256-gcm-v2', 'utf8'),
        32,
      ),
    );
    globalForKey.__myCgcSessionKey = derived;
    return derived;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'SESSION_SECRET must be set to a random secret of at least 32 characters in production.',
    );
  }

  // Ephemeral in-memory fallback strictly for non-production local dev
  const devKey = randomBytes(32);
  globalForKey.__myCgcSessionKey = devKey;
  return devKey;
}

function sealPayload(payloadObj: unknown): string {
  const key = getSessionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const payload = JSON.stringify(payloadObj);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function unsealPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 4 || parts[0] !== 'v2') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) return null;

    const decipher = createDecipheriv('aes-256-gcm', getSessionKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseSessionObject(parsed: Record<string, unknown> | null): PortalSessionData | null {
  if (!parsed) return null;
  const studentId = typeof parsed.studentId === 'string' ? parsed.studentId.trim() : '';
  const password = typeof parsed.password === 'string' ? parsed.password : '';
  const issuedAt = typeof parsed.issuedAt === 'number' ? parsed.issuedAt : 0;
  const remember = parsed.remember !== false;
  const rawCookies = Array.isArray(parsed.cookies) ? parsed.cookies : [];

  if (!studentId || !password || !issuedAt || rawCookies.length === 0) return null;

  const maxAgeMs = remember ? MAX_SESSION_AGE_MS : EPHEMERAL_TTL_SECONDS * 1000;
  if (Date.now() - issuedAt > maxAgeMs) return null;

  const cookies: SerializedCookie[] = [];
  for (const c of rawCookies) {
    if (!c || typeof c !== 'object') continue;
    const rec = c as Partial<SerializedCookie>;
    if (
      typeof rec.name === 'string' &&
      typeof rec.value === 'string' &&
      typeof rec.domain === 'string' &&
      typeof rec.path === 'string'
    ) {
      cookies.push({
        name: rec.name,
        value: rec.value,
        domain: rec.domain,
        path: rec.path,
        ...(typeof rec.expiresAt === 'number' ? { expiresAt: rec.expiresAt } : {}),
      });
    }
  }
  if (!cookies.length) return null;

  return { studentId, password, cookies, issuedAt, remember };
}

export function sealSession(data: PortalSessionData): string {
  return sealPayload({
    studentId: data.studentId,
    password: data.password,
    cookies: data.cookies,
    issuedAt: data.issuedAt,
    remember: data.remember,
  });
}

export function unsealSession(token: string): PortalSessionData | null {
  return parseSessionObject(unsealPayload(token));
}

function parseCookieHeader(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (name) {
      try {
        out[name] = decodeURIComponent(val);
      } catch {
        out[name] = val;
      }
    }
  }
  return out;
}

export function parseOpaqueSessionIdFromRequest(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (!cookieToken) return null;
  const outer = unsealPayload(cookieToken);
  if (outer && typeof outer.sid === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(outer.sid)) {
    return outer.sid;
  }
  return null;
}

export async function revokeRedisSessionId(sid: string): Promise<void> {
  if (!isUpstashConfigured() || !/^[A-Za-z0-9_-]{32,64}$/.test(sid)) return;
  await redisDel(`${REDIS_SESSION_PREFIX}${sid}`);
}

/**
 * Reads the active ERP session strictly from the HttpOnly cookie (never headers/body).
 * Resolves Upstash-backed opaque session IDs when UPSTASH_REDIS_REST_* are configured.
 * Throws `SessionStoreUnavailableError` (503) if Redis fails transiently so users aren't falsely logged out.
 */
export async function readSessionFromRequest(req: Request): Promise<PortalSessionData | null> {
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (!cookieToken) return null;

  const outer = unsealPayload(cookieToken);
  if (!outer) return null;

  // Upstash-backed revocable session reference
  if (typeof outer.sid === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(outer.sid)) {
    if (!isUpstashConfigured()) return null;
    const stored = await redisGetResult(`${REDIS_SESSION_PREFIX}${outer.sid}`);
    if (!stored.ok) {
      throw new SessionStoreUnavailableError();
    }
    if (!stored.value) return null;
    const session = unsealSession(stored.value);
    if (!session) return null;
    return { ...session, sessionId: outer.sid };
  }

  return parseSessionObject(outer);
}

/**
 * Validates explicit login credentials submitted during sign-in (never persisted).
 */
export function resolveExplicitLoginCredentials(
  body: { username?: unknown; password?: unknown } | null,
): LoginCredentials | null {
  const rawUser = typeof body?.username === 'string' ? body.username.trim() : '';
  const rawPass = typeof body?.password === 'string' ? body.password : '';
  if (!rawUser || !rawPass) return null;
  if (
    rawUser.length > 64 ||
    rawPass.length > 256 ||
    /[\r\n\0]/.test(rawUser) ||
    /\0/.test(rawPass)
  ) {
    return null;
  }
  return { username: rawUser, password: rawPass };
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (proto) return proto === 'https';
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function attachSessionCookie(
  res: NextResponse,
  data: PortalSessionData,
  req?: Request,
): Promise<void> {
  const ttlSeconds = data.remember ? REMEMBER_TTL_SECONDS : EPHEMERAL_TTL_SECONDS;
  let cookieValue: string;

  if (isUpstashConfigured()) {
    const sid = data.sessionId || randomBytes(32).toString('base64url');
    const saved = await redisSetEx(
      `${REDIS_SESSION_PREFIX}${sid}`,
      ttlSeconds,
      sealSession(data),
    );
    if (!saved) {
      if (process.env.NODE_ENV === 'production') {
        logErpEvent({
          route: 'session:redisSetEx',
          status: 503,
          errorCode: 'SESSION_STORE_UNAVAILABLE',
          durationMs: 0,
        });
        throw new SessionStoreUnavailableError();
      }
      logErpEvent({
        route: 'session:redisSetEx',
        status: 500,
        errorCode: 'REDIS_FALLBACK',
        durationMs: 0,
      });
    }
    cookieValue = saved
      ? sealPayload({ sid, issuedAt: data.issuedAt, remember: data.remember })
      : sealSession(data);
  } else {
    cookieValue = sealSession(data);
  }

  const secure = process.env.NODE_ENV === 'production' ? true : isHttpsRequest(req);
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: cookieValue,
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    ...(data.remember ? { maxAge: REMEMBER_TTL_SECONDS } : {}),
  });
}

export async function clearSessionCookie(res: NextResponse, req?: Request): Promise<void> {
  if (req && isUpstashConfigured()) {
    const cookies = parseCookieHeader(req.headers.get('cookie'));
    for (const cookieName of [SESSION_COOKIE_NAME, LEGACY_SESSION_COOKIE_NAME]) {
      const cookieToken = cookies[cookieName];
      if (!cookieToken) continue;
      const outer = unsealPayload(cookieToken);
      if (outer && typeof outer.sid === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(outer.sid)) {
        await redisDel(`${REDIS_SESSION_PREFIX}${outer.sid}`);
      }
    }
  }

  const secure = process.env.NODE_ENV === 'production' ? true : isHttpsRequest(req);
  for (const cookieName of [SESSION_COOKIE_NAME, LEGACY_SESSION_COOKIE_NAME]) {
    res.cookies.set({
      name: cookieName,
      value: '',
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 0,
    });
  }
}

export function sessionStoreUnavailableResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Session service is temporarily unavailable. Please retry shortly.' },
    {
      status: 503,
      headers: {
        ...NO_STORE_HEADERS,
        'Retry-After': '5',
      },
    },
  );
}

/**
 * Reads and parses a JSON request body while rejecting payloads exceeding `maxBytes`
 * (checked via Content-Length and actual byte length) before calling `JSON.parse`.
 */
export async function readJsonBodyCapped(
  req: Request,
  maxBytes = 16 * 1024,
): Promise<{ tooLarge: true } | { tooLarge: false; data: unknown }> {
  const lenHeader = req.headers.get('content-length');
  if (lenHeader) {
    const parsedLen = Number(lenHeader);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return { tooLarge: true };
    }
  }
  const text = await req.text().catch(() => '');
  if (text.length > maxBytes || Buffer.byteLength(text, 'utf8') > maxBytes) {
    return { tooLarge: true };
  }
  if (!text) return { tooLarge: false, data: null };
  try {
    return { tooLarge: false, data: JSON.parse(text) as unknown };
  } catch {
    return { tooLarge: false, data: null };
  }
}

export async function expiredSessionResponse(req: Request): Promise<NextResponse> {
  const res = NextResponse.json(
    { error: 'Session expired. Sign in again' },
    { status: 401, headers: NO_STORE_HEADERS },
  );
  await clearSessionCookie(res, req);
  return res;
}
