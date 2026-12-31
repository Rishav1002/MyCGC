import * as cheerio from 'cheerio';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export class ErpError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ErpError';
    this.status = status;
  }
}

export interface SerializedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expiresAt?: number;
}

function normalizeCookiePath(rawPath?: string): string {
  const trimmed = (rawPath || '/').trim();
  if (!trimmed.startsWith('/')) return '/';
  return trimmed.length > 1 && trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
}

function pathMatches(reqPath: string, cookiePath: string): boolean {
  if (cookiePath === '/') return true;
  if (reqPath === cookiePath) return true;
  return reqPath.startsWith(`${cookiePath}/`);
}

export class CookieJar {
  private cookies = new Map<string, SerializedCookie>();
  private dirty = false;

  static fromSerialized(entries: unknown): CookieJar {
    const jar = new CookieJar();
    if (!Array.isArray(entries)) return jar;
    const now = Date.now();
    for (const item of entries) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<SerializedCookie>;
      if (
        typeof rec.name !== 'string' ||
        typeof rec.value !== 'string' ||
        typeof rec.domain !== 'string' ||
        typeof rec.path !== 'string'
      ) {
        continue;
      }
      const domain = rec.domain.toLowerCase().trim();
      if (!domain || (domain !== 'cgc.ac.in' && !domain.endsWith('.cgc.ac.in'))) {
        continue;
      }
      if (typeof rec.expiresAt === 'number' && rec.expiresAt <= now) {
        continue;
      }
      const path = normalizeCookiePath(rec.path);
      jar.cookies.set(`${domain}|${path}|${rec.name}`, {
        name: rec.name,
        value: rec.value,
        domain,
        path,
        ...(typeof rec.expiresAt === 'number' ? { expiresAt: rec.expiresAt } : {}),
      });
    }
    jar.dirty = false;
    return jar;
  }

  serialize(): SerializedCookie[] {
    const now = Date.now();
    const out: SerializedCookie[] = [];
    for (const [key, c] of this.cookies.entries()) {
      if (c.expiresAt !== undefined && c.expiresAt <= now) {
        this.cookies.delete(key);
        continue;
      }
      out.push({ ...c });
    }
    return out;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  resetDirty(): void {
    this.dirty = false;
  }

  store(setCookies: string[], url: string) {
    if (!setCookies.length) return;
    const parsedUrl = new URL(url);
    const now = Date.now();

    for (const raw of setCookies) {
      const [nv, ...attrs] = raw.split(';').map((p) => p.trim());
      const eq = nv.indexOf('=');
      if (eq === -1) continue;
      const name = nv.slice(0, eq).trim();
      const value = nv.slice(eq + 1).trim();
      if (!name) continue;

      let domain = parsedUrl.hostname.toLowerCase();
      let cookiePath = '/';
      let expiresAt: number | undefined;
      let expired = false;

      for (const attr of attrs) {
        const attrEq = attr.indexOf('=');
        const ak = (attrEq === -1 ? attr : attr.slice(0, attrEq)).trim().toLowerCase();
        const av = attrEq === -1 ? '' : attr.slice(attrEq + 1).trim();

        if (ak === 'domain' && av) {
          const cand = av.replace(/^\./, '').toLowerCase();
          if (cand === 'cgc.ac.in' || cand.endsWith('.cgc.ac.in')) {
            domain = cand;
          }
        } else if (ak === 'path' && av) {
          cookiePath = normalizeCookiePath(av);
        } else if (ak === 'max-age' && av) {
          const secs = Number(av);
          if (Number.isFinite(secs)) {
            if (secs <= 0) {
              expired = true;
            } else {
              expiresAt = now + secs * 1000;
            }
          }
        } else if (ak === 'expires' && av && expiresAt === undefined && !expired) {
          const ts = Date.parse(av);
          if (Number.isFinite(ts)) {
            if (ts <= now) {
              expired = true;
            } else {
              expiresAt = ts;
            }
          }
        }
      }

      const key = `${domain}|${cookiePath}|${name}`;
      if (expired) {
        if (this.cookies.delete(key)) {
          this.dirty = true;
        }
        continue;
      }

      this.cookies.set(key, {
        name,
        value,
        domain,
        path: cookiePath,
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      });
      this.dirty = true;
    }
  }

  headerFor(url: string): string {
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.toLowerCase();
    const now = Date.now();
    const out: string[] = [];

    for (const [key, c] of this.cookies.entries()) {
      if (c.expiresAt !== undefined && c.expiresAt <= now) {
        this.cookies.delete(key);
        continue;
      }
      if ((host === c.domain || host.endsWith(`.${c.domain}`)) && pathMatches(parsedUrl.pathname, c.path)) {
        out.push(`${c.name}=${c.value}`);
      }
    }
    return out.join('; ');
  }
}

/**
 * Upgrades `http:` redirect targets on trusted `cgc.ac.in` subdomains to `https:`
 * before strict validation in `assertSafeCgcUrl()`.
 */
function upgradeCgcRedirectToHttps(rawUrl: string, base?: string): string {
  try {
    const resolved = base ? new URL(rawUrl, base) : new URL(rawUrl);
    const host = resolved.hostname.toLowerCase();
    if (
      resolved.protocol === 'http:' &&
      (host === 'cgc.ac.in' || host.endsWith('.cgc.ac.in'))
    ) {
      resolved.protocol = 'https:';
    }
    return resolved.toString();
  } catch {
    return rawUrl;
  }
}

export function assertSafeCgcUrl(rawUrl: string, base?: string, allowedHosts?: ReadonlySet<string>): URL {
  let parsed: URL;
  try {
    parsed = base ? new URL(rawUrl, base) : new URL(rawUrl);
  } catch {
    throw new ErpError('Invalid portal URL', 400);
  }
  if (parsed.protocol !== 'https:') {
    throw new ErpError('Only HTTPS portal URLs are allowed', 403);
  }
  if (parsed.username || parsed.password) {
    throw new ErpError('URL credentials are not allowed', 403);
  }
  const host = parsed.hostname.toLowerCase();
  if (allowedHosts) {
    if (!allowedHosts.has(host)) {
      throw new ErpError('Untrusted portal host blocked', 403);
    }
  } else if (host !== 'cgc.ac.in' && !host.endsWith('.cgc.ac.in')) {
    throw new ErpError('Untrusted portal host blocked', 403);
  }
  return parsed;
}

async function readResponseWithCap(res: Response, maxBytes?: number): Promise<ArrayBuffer> {
  if (!maxBytes) {
    return res.arrayBuffer();
  }

  const contentLengthRaw = res.headers.get('content-length');
  if (contentLengthRaw) {
    const declared = Number(contentLengthRaw);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ErpError('File exceeds maximum allowed size.', 413);
    }
  }

  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw new ErpError('File exceeds maximum allowed size.', 413);
    }
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => null);
        throw new ErpError('File exceeds maximum allowed size.', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

export async function fetchWithJar(
  jar: CookieJar,
  url: string,
  opts: RequestInit = {},
  maxRedirects = 8,
  maxBytes?: number,
  allowedHosts?: ReadonlySet<string>,
  signal?: AbortSignal,
): Promise<{
  status: number;
  url: string;
  text: string;
  contentType: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}> {
  let currentUrl = assertSafeCgcUrl(url, undefined, allowedHosts).toString();
  let currentOpts: RequestInit = { ...opts };

  for (let i = 0; i < maxRedirects; i++) {
    if (signal?.aborted) {
      throw new ErpError('CGC ERP server took too long to respond. Please retry.', 504);
    }

    const validatedUrl = assertSafeCgcUrl(currentUrl, undefined, allowedHosts);
    currentUrl = validatedUrl.toString();

    const headers = new Headers(currentOpts.headers || {});
    headers.set('User-Agent', DEFAULT_UA);
    const cookieHeader = jar.headerFor(currentUrl);
    if (cookieHeader) headers.set('Cookie', cookieHeader);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 13000);
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        ...currentOpts,
        cache: 'no-store',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ErpError('CGC ERP server took too long to respond. Please retry.', 504);
      }
      throw new ErpError('Unable to reach CGC ERP right now. Please retry.', 502);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }

    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie') as string]
          : [];
    jar.store(setCookies, currentUrl);

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        const buf = await readResponseWithCap(res, maxBytes);
        const text = new TextDecoder('utf-8').decode(buf);
        return {
          status: res.status,
          url: currentUrl,
          text,
          contentType: res.headers.get('content-type') || '',
          arrayBuffer: async () => buf,
        };
      }
      const upgradedLoc = upgradeCgcRedirectToHttps(loc, currentUrl);
      currentUrl = assertSafeCgcUrl(upgradedLoc, currentUrl, allowedHosts).toString();
      currentOpts = { method: 'GET', headers: { Referer: currentUrl } };
      continue;
    }

    const buf = await readResponseWithCap(res, maxBytes);
    const text = new TextDecoder('utf-8').decode(buf);
    return {
      status: res.status,
      url: currentUrl,
      text,
      contentType: res.headers.get('content-type') || '',
      arrayBuffer: async () => buf,
    };
  }

  throw new ErpError('Too many redirects from CGC portal', 502);
}

export function isErpAuthRedirect(res: { status: number; url: string; text: string }): boolean {
  if (res.status === 401 || res.status === 403) return true;
  // Do NOT treat upstream 5xx or 404 outages as expired student sessions
  try {
    const parsed = new URL(res.url);
    const host = parsed.hostname.toLowerCase();
    if (host === 'login.cgc.ac.in') return true;
    if (/\/login(?:\.aspx)?$/i.test(parsed.pathname)) return true;
  } catch {
    return false;
  }
  return res.text.includes('id="txtuser"') && res.text.includes('id="txtpass"');
}

export function isErpUpstreamOutage(res: { status: number }): boolean {
  return res.status >= 500 || res.status === 404;
}

const MAX_INLINE_AVATAR_CHARS = 2 * 1024 * 1024;
const VALID_AVATAR_DATA_URL_RE =
  /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeInlineAvatarDataUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX_INLINE_AVATAR_CHARS) return null;
  const trimmed = raw.trim();
  return VALID_AVATAR_DATA_URL_RE.test(trimmed) ? trimmed : null;
}

export function extractHiddenInputs(html: string): Record<string, string> {
  const $ = cheerio.load(html);
  const out: Record<string, string> = {};
  $('input').each((_, el) => {
    const name = $(el).attr('name');
    if (!name) return;
    out[name] = $(el).attr('value') ?? '';
  });
  return out;
}

export async function loginToCgcPortal(username: string, password: string): Promise<{
  jar: CookieJar;
  landingUrl: string;
}> {
  const jar = new CookieJar();
  const getLogin = await fetchWithJar(jar, 'https://login.cgc.ac.in/');
  if (getLogin.status >= 400) {
    throw new ErpError('CGC login portal is currently unreachable', 502);
  }

  const hidden = extractHiddenInputs(getLogin.text);
  const smMatch = getLogin.text.match(/Sys\.WebForms\.PageRequestManager\._initialize\(['"]([^'"]+)['"]/);
  const scriptManagerId = smMatch ? smMatch[1] : 'Scriptmanager1';

  const form = new URLSearchParams();
  form.set(scriptManagerId, 'updLogin|btnLogin');
  form.set('__EVENTTARGET', '');
  form.set('__EVENTARGUMENT', '');
  form.set('__VIEWSTATE', hidden['__VIEWSTATE'] || '');
  form.set('__VIEWSTATEGENERATOR', hidden['__VIEWSTATEGENERATOR'] || '');
  form.set('__EVENTVALIDATION', hidden['__EVENTVALIDATION'] || '');
  form.set('inpHide', hidden['inpHide'] || '');
  form.set('txtuser', username);
  form.set('txtpass', password);
  form.set('__ASYNCPOST', 'true');
  form.set('btnLogin', 'Login');

  const postLogin = await fetchWithJar(jar, 'https://login.cgc.ac.in/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Origin: 'https://login.cgc.ac.in',
      Referer: 'https://login.cgc.ac.in/',
      'X-MicrosoftAjax': 'Delta=true',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: form.toString(),
  });

  const redirectMatch = postLogin.text.match(/\|pageRedirect\|\|([^|]+)\|/);
  if (!redirectMatch) {
    const $ = cheerio.load(postLogin.text);
    const infoMsg = $('#lblInfo').text().trim();
    throw new ErpError(infoMsg || 'Invalid Student ID or password', 401);
  }

  let decodedRedirect = redirectMatch[1];
  try {
    decodedRedirect = decodeURIComponent(redirectMatch[1]);
  } catch {
    // Keep raw target if percent-decoding fails
  }
  const safeRedirectTarget = upgradeCgcRedirectToHttps(decodedRedirect, 'https://login.cgc.ac.in/');
  const landingUrl = assertSafeCgcUrl(safeRedirectTarget, 'https://login.cgc.ac.in/').toString();
  return { jar, landingUrl };
}

export interface ErpSessionRunResult<T> {
  data: T;
  cookies: SerializedCookie[];
  refreshed: boolean;
  cookiesDirty: boolean;
}

/**
 * Runs an ERP workflow with the hydrated `CookieJar` first (zero redundant logins).
 * If IIS expired the upstream ~20m session, silently re-authenticates once via
 * `loginToCgcPortal`, retries `fn` with the fresh jar, and returns refreshed cookies.
 */
export async function withErpSession<T>(
  session: {
    studentId: string;
    password: string;
    cookies: SerializedCookie[];
  },
  fn: (jar: CookieJar) => Promise<{ result: T; authExpired: boolean }>,
): Promise<ErpSessionRunResult<T>> {
  const jar = CookieJar.fromSerialized(session.cookies);
  const first = await fn(jar);
  if (!first.authExpired) {
    return {
      data: first.result,
      cookies: jar.serialize(),
      refreshed: false,
      cookiesDirty: jar.isDirty(),
    };
  }

  const freshLogin = await loginToCgcPortal(session.studentId, session.password);
  const second = await fn(freshLogin.jar);
  if (second.authExpired) {
    throw new ErpError('Session expired. Sign in again', 401);
  }

  return {
    data: second.result,
    cookies: freshLogin.jar.serialize(),
    refreshed: true,
    cookiesDirty: true,
  };
}
