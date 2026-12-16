import { NextResponse } from 'next/server';
import { TERRITORY_COOKIE, territoryCookieOptions } from '../../../../lib/territory/session.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function originAllowed(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = request.headers.get('host');
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request) {
  if (!originAllowed(request)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 403 });
  }

  const url = request.nextUrl.clone();
  url.pathname = '/territory/login';
  url.search = '';
  const response = NextResponse.redirect(url, 303);
  response.cookies.set(TERRITORY_COOKIE, '', {
    ...territoryCookieOptions(),
    maxAge: 0,
    expires: new Date(0),
  });
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
