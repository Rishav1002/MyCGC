import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'cgc_mate_session';
const MAX_SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const NO_STORE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
};

export interface PortalCredentials {
  username: string;
  password: string;
}

const globalForKey = globalThis as typeof globalThis & {
  __cgcMateSessionKey?: Buffer;
};

function getSessionKey(): Buffer {
  if (globalForKey.__cgcMateSessionKey) {
    return globalForKey.__cgcMateSessionKey;
  }

  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    const key = createHash('sha256').update(envSecret).digest();
    globalForKey.__cgcMateSessionKey = key;
    return key;
  }

  const keyFile = path.join(os.tmpdir(), 'cgc_mate_session_v1.key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        const key = Buffer.from(hex, 'hex');
        globalForKey.__cgcMateSessionKey = key;
        return key;
      }
    }
    const generated = randomBytes(32);
    fs.writeFileSync(keyFile, generated.toString('hex'), { mode: 0o600 });
    globalForKey.__cgcMateSessionKey = generated;
    return generated;
  } catch {
    const fallback = randomBytes(32);
    globalForKey.__cgcMateSessionKey = fallback;
    return fallback;
  }
}

export function sealCredentials(creds: PortalCredentials): string {
  const key = getSessionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const payload = JSON.stringify({
    u: creds.username,
    p: creds.password,
    t: Date.now(),
  });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealCredentials(token: string): PortalCredentials | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) return null;

    const decipher = createDecipheriv('aes-256-gcm', getSessionKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain) as { u?: unknown; p?: unknown; t?: unknown };
    if (
      typeof parsed.u !== 'string' ||
      typeof parsed.p !== 'string' ||
      typeof parsed.t !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.t > MAX_SESSION_AGE_MS) return null;
    if (!parsed.u.trim() || !parsed.p) return null;
    return { username: parsed.u.trim(), password: parsed.p };
  } catch {
    return null;
  }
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

export function readSessionFromRequest(req: Request): PortalCredentials | null {
  const headerToken = req.headers.get('x-portal-session')?.trim();
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];

  if (cookieToken) {
    const creds = unsealCredentials(cookieToken);
    if (creds) return creds;
  }
  if (headerToken) {
    return unsealCredentials(headerToken);
  }
  return null;
}

/**
 * Resolves credentials cleanly from either an explicit login body (capped)
 * or the encrypted HttpOnly session cookie so post-login requests never expose
 * raw credentials in client storage or network payloads.
 */
export function resolvePortalCredentials(
  req: Request,
  body: { username?: unknown; password?: unknown } | null,
): PortalCredentials | null {
  const rawUser = typeof body?.username === 'string' ? body.username.trim() : '';
  const rawPass = typeof body?.password === 'string' ? body.password : '';
  if (rawUser && rawPass) {
    if (rawUser.length > 64 || rawPass.length > 256) return null;
    return { username: rawUser, password: rawPass };
  }
  return readSessionFromRequest(req);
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

export function attachSessionCookie(
  res: NextResponse,
  creds: PortalCredentials,
  remember = true,
  req?: Request,
): void {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: sealCredentials(creds),
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    path: '/',
    ...(remember ? { maxAge: 60 * 60 * 24 * 30 } : {}),
  });
}

export function clearSessionCookie(res: NextResponse, req?: Request): void {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    path: '/',
    maxAge: 0,
  });
}
