import { NextResponse } from 'next/server';
import { clearSessionCookie, NO_STORE_HEADERS } from '@/lib/erp/session';

export async function POST(req: Request) {
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  await clearSessionCookie(res, req);
  return res;
}
