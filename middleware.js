import { NextResponse } from 'next/server';
import { sanitizeNext } from './lib/territory/safeNext.mjs';
import { getSessionSecretKey, TERRITORY_COOKIE, verifyTerritorySession } from './lib/territory/session.mjs';

function normalizePath(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

function isPublicTerritoryPath(pathname) {
  return pathname === '/territory/login'
    || pathname === '/api/territory/login'
    || pathname === '/api/territory/logout';
}

function privateHeaders(response) {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

function loginRedirect(request, pathname) {
  const url = request.nextUrl.clone();
  url.pathname = '/territory/login';
  url.search = '';
  const next = sanitizeNext(pathname + request.nextUrl.search);
  if (next !== '/territory') url.searchParams.set('next', next);
  return privateHeaders(NextResponse.redirect(url));
}

export async function middleware(request) {
  const pathname = normalizePath(request.nextUrl.pathname);
  const secret = getSessionSecretKey();
  const token = request.cookies.get(TERRITORY_COOKIE)?.value;
  const session = secret ? await verifyTerritorySession(token) : null;

  if (isPublicTerritoryPath(pathname)) {
    if (pathname === '/territory/login' && session) {
      const url = request.nextUrl.clone();
      url.pathname = '/territory';
      url.search = '';
      return privateHeaders(NextResponse.redirect(url));
    }
    return privateHeaders(NextResponse.next());
  }

  if (!session) {
    if (pathname.startsWith('/api/')) {
      const accept = request.headers.get('accept') || '';
      if (accept.includes('text/html')) return loginRedirect(request, pathname);
      return privateHeaders(NextResponse.json(
        { error: 'Unauthorized', login: '/territory/login' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      ));
    }
    return loginRedirect(request, pathname);
  }

  return privateHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    '/territory',
    '/territory/:path*',
    '/api/territory',
    '/api/territory/:path*',
  ],
};
