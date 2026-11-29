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

export class CookieJar {
  private cookies = new Map<string, { name: string; value: string; domain: string; path: string }>();

  store(setCookies: string[], url: string) {
    const parsedUrl = new URL(url);
    for (const raw of setCookies) {
      const [nv, ...attrs] = raw.split(';').map((p) => p.trim());
      const eq = nv.indexOf('=');
      if (eq === -1) continue;
      const name = nv.slice(0, eq);
      const value = nv.slice(eq + 1);
      let domain = parsedUrl.hostname.toLowerCase();
      let cookiePath = '/';

      for (const attr of attrs) {
        const [ak, av] = attr.split('=');
        const key = ak.toLowerCase();
        if (key === 'domain' && av) domain = av.replace(/^\./, '').toLowerCase();
        if (key === 'path' && av) cookiePath = av;
      }
      this.cookies.set(`${domain}|${cookiePath}|${name}`, { name, value, domain, path: cookiePath });
    }
  }

  headerFor(url: string): string {
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.toLowerCase();
    const out: string[] = [];
    for (const c of this.cookies.values()) {
      if ((host === c.domain || host.endsWith(`.${c.domain}`)) && parsedUrl.pathname.startsWith(c.path)) {
        out.push(`${c.name}=${c.value}`);
      }
    }
    return out.join('; ');
  }
}

export function assertSafeCgcUrl(rawUrl: string, base?: string): URL {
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
  if (host !== 'cgc.ac.in' && !host.endsWith('.cgc.ac.in')) {
    throw new ErpError('Untrusted portal host blocked', 403);
  }
  return parsed;
}

export async function fetchWithJar(
  jar: CookieJar,
  url: string,
  opts: RequestInit = {},
  maxRedirects = 8
): Promise<{ status: number; url: string; text: string; contentType: string; arrayBuffer: () => Promise<ArrayBuffer> }> {
  let currentUrl = assertSafeCgcUrl(url).toString();
  let currentOpts: RequestInit = { ...opts };

  for (let i = 0; i < maxRedirects; i++) {
    const validatedUrl = assertSafeCgcUrl(currentUrl);
    currentUrl = validatedUrl.toString();

    const headers = new Headers(currentOpts.headers || {});
    headers.set('User-Agent', DEFAULT_UA);
    const cookieHeader = jar.headerFor(currentUrl);
    if (cookieHeader) headers.set('Cookie', cookieHeader);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 13000);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        ...currentOpts,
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
        return {
          status: res.status,
          url: currentUrl,
          text: await res.text(),
          contentType: res.headers.get('content-type') || '',
          arrayBuffer: () => res.arrayBuffer(),
        };
      }
      currentUrl = assertSafeCgcUrl(loc, currentUrl).toString();
      currentOpts = { method: 'GET', headers: { Referer: currentUrl } };
      continue;
    }

    const buf = await res.arrayBuffer();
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
  if (res.status >= 400) return true;
  try {
    const host = new URL(res.url).hostname.toLowerCase();
    if (host === 'login.cgc.ac.in') return true;
  } catch {
    return true;
  }
  return res.text.includes('id="txtuser"') && res.text.includes('id="txtpass"');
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

  const landingUrl = new URL(decodeURIComponent(redirectMatch[1]), 'https://login.cgc.ac.in/').toString();
  return { jar, landingUrl };
}
