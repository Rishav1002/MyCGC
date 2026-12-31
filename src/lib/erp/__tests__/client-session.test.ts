import { describe, expect, it, vi } from 'vitest';
import {
  assertSafeCgcUrl,
  CookieJar,
  isErpAuthRedirect,
  isErpUpstreamOutage,
  sanitizeInlineAvatarDataUrl,
} from '@/lib/erp/client';
import { getRecentWeekdayIsos } from '@/lib/attendance-math';
import { safeExternalUrl } from '@/lib/format';
import { logErpEvent } from '@/lib/erp/telemetry';

describe('assertSafeCgcUrl & CookieJar security boundaries', () => {
  it('assertSafeCgcUrl blocks insecure schemes, userinfo, and lookalike domains', () => {
    expect(assertSafeCgcUrl('https://student.cgc.ac.in/Dashboard.aspx').hostname).toBe(
      'student.cgc.ac.in',
    );
    expect(assertSafeCgcUrl('/Attendance.aspx', 'https://student.cgc.ac.in').toString()).toBe(
      'https://student.cgc.ac.in/Attendance.aspx',
    );

    expect(() => assertSafeCgcUrl('http://student.cgc.ac.in/Dashboard.aspx')).toThrow();
    expect(() => assertSafeCgcUrl('https://user:pass@student.cgc.ac.in/Dashboard.aspx')).toThrow();
    expect(() => assertSafeCgcUrl('https://evil-cgc.ac.in/Dashboard.aspx')).toThrow();
    expect(() => assertSafeCgcUrl('https://cgc.ac.in.evil.com/Dashboard.aspx')).toThrow();
  });

  it('CookieJar enforces path boundaries, Max-Age=0 deletion, and serialize round-trip', () => {
    const jar = new CookieJar();
    jar.store(
      [
        'CGCAuth=tok123; Domain=.cgc.ac.in; Path=/; HttpOnly',
        'AdminOnly=secret; Domain=.cgc.ac.in; Path=/Admin; HttpOnly',
        'LoginOnly=hostonly; Path=/; HttpOnly',
      ],
      'https://login.cgc.ac.in/',
    );

    expect(jar.isDirty()).toBe(true);
    expect(jar.headerFor('https://student.cgc.ac.in/Dashboard.aspx')).toBe('CGCAuth=tok123');
    expect(jar.headerFor('https://student.cgc.ac.in/AdminEvil')).toBe('CGCAuth=tok123');
    expect(jar.headerFor('https://student.cgc.ac.in/Admin/Panel')).toBe(
      'CGCAuth=tok123; AdminOnly=secret',
    );
    expect(jar.headerFor('https://login.cgc.ac.in/')).toBe('CGCAuth=tok123; LoginOnly=hostonly');

    // Max-Age=0 deletes cookie
    jar.store(
      ['AdminOnly=; Domain=.cgc.ac.in; Path=/Admin; Max-Age=0'],
      'https://student.cgc.ac.in/Admin',
    );
    expect(jar.headerFor('https://student.cgc.ac.in/Admin/Panel')).toBe('CGCAuth=tok123');

    // Round-trip serialize -> fromSerialized ignores untrusted domains
    const serialized = jar.serialize();
    const rehydrated = CookieJar.fromSerialized([
      ...serialized,
      { name: 'Evil', value: 'x', domain: 'evil.com', path: '/' },
    ]);
    expect(rehydrated.headerFor('https://student.cgc.ac.in/Dashboard.aspx')).toBe(
      'CGCAuth=tok123',
    );
    expect(rehydrated.serialize()).toHaveLength(2);
  });

  it('logErpEvent emits structured non-PII JSON and warns on empty core modules', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    logErpEvent({
      route: '/api/portal/sync',
      syncMode: 'full',
      status: 200,
      durationMs: 412,
      moduleStatus: { chartData: true, weeklyRoutine: true },
    });
    expect(infoSpy).toHaveBeenCalledTimes(1);
    const infoParsed = JSON.parse(String(infoSpy.mock.calls[0][0])) as Record<string, unknown>;
    expect(infoParsed).toMatchObject({
      service: 'my-cgc-erp',
      route: '/api/portal/sync',
      syncMode: 'full',
      status: 200,
      durationMs: 412,
    });

    logErpEvent({
      route: '/api/portal/sync',
      syncMode: 'full',
      status: 200,
      errorCode: 'PARSER_EMPTY',
      emptyModule: 'attendance',
      durationMs: 250,
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const warnParsed = JSON.parse(String(warnSpy.mock.calls[0][0])) as Record<string, unknown>;
    expect(warnParsed).toMatchObject({
      errorCode: 'PARSER_EMPTY',
      emptyModule: 'attendance',
    });

    warnSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it('isErpAuthRedirect ignores upstream 5xx/404 outages and detects true auth failures', () => {
    const normalPage = '<html><body>Dashboard</body></html>';
    for (const status of [500, 502, 503, 504, 404]) {
      expect(
        isErpAuthRedirect({
          status,
          url: 'https://student.cgc.ac.in/Dashboard.aspx',
          text: normalPage,
        }),
      ).toBe(false);
      expect(isErpUpstreamOutage({ status })).toBe(true);
    }

    expect(isErpUpstreamOutage({ status: 200 })).toBe(false);
    expect(isErpUpstreamOutage({ status: 401 })).toBe(false);

    expect(
      isErpAuthRedirect({
        status: 401,
        url: 'https://student.cgc.ac.in/Dashboard.aspx',
        text: normalPage,
      }),
    ).toBe(true);
    expect(
      isErpAuthRedirect({
        status: 403,
        url: 'https://student.cgc.ac.in/Dashboard.aspx',
        text: normalPage,
      }),
    ).toBe(true);
    expect(
      isErpAuthRedirect({
        status: 200,
        url: 'https://login.cgc.ac.in/',
        text: normalPage,
      }),
    ).toBe(true);
    expect(
      isErpAuthRedirect({
        status: 200,
        url: 'https://student.cgc.ac.in/Login.aspx',
        text: normalPage,
      }),
    ).toBe(true);
    expect(
      isErpAuthRedirect({
        status: 200,
        url: 'https://student.cgc.ac.in/Dashboard.aspx',
        text: '<input id="txtuser" /><input id="txtpass" />',
      }),
    ).toBe(true);
  });

  it('validates inline avatar data URLs and external HTTPS links strictly', () => {
    const validJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const validPng = 'data:image/png;base64,iVBORw0KGgo=';
    expect(sanitizeInlineAvatarDataUrl(validJpg)).toBe(validJpg);
    expect(sanitizeInlineAvatarDataUrl(validPng)).toBe(validPng);
    expect(sanitizeInlineAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(sanitizeInlineAvatarDataUrl('http://student.cgc.ac.in/a.jpg')).toBeNull();
    expect(sanitizeInlineAvatarDataUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeInlineAvatarDataUrl(`data:image/png;base64,${'A'.repeat(2 * 1024 * 1024)}`)).toBeNull();

    expect(safeExternalUrl('https://student.cgc.ac.in/notice.pdf')).toBe(
      'https://student.cgc.ac.in/notice.pdf',
    );
    expect(safeExternalUrl('http://student.cgc.ac.in/notice.pdf')).toBeNull();
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
  });

  it('getRecentWeekdayIsos returns the last N non-Sunday dates in ascending order', () => {
    // 2027-01-03 is a Sunday; should skip Sunday and return Thu, Fri, Sat
    expect(getRecentWeekdayIsos('2027-01-03', 3)).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    // 2027-01-05 is a Tuesday; should skip Sun 2027-01-03 and return Sat, Mon, Tue
    expect(getRecentWeekdayIsos('2027-01-05', 3)).toEqual([
      '2027-01-02',
      '2027-01-04',
      '2027-01-05',
    ]);
  });
});
