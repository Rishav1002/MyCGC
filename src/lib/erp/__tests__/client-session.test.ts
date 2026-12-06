import { describe, expect, it, vi } from 'vitest';
import { assertSafeCgcUrl, CookieJar } from '@/lib/erp/client';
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
});
