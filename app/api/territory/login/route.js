import { NextResponse } from 'next/server';
import { authenticateTerritoryUser } from '../../../../lib/territory/auth.mjs';
import { sanitizeNext } from '../../../../lib/territory/safeNext.mjs';
import {
  getSessionSecretKey,
  signTerritorySession,
  TERRITORY_COOKIE,
  territoryCookieOptions,
} from '../../../../lib/territory/session.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

const failures = new Map();
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED = 500;

function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : '';
  return (ip || 'unknown').slice(0, 64);
}

function failureCount(ip) {
  const now = Date.now();
  const rec = failures.get(ip);
  if (!rec || rec.resetAt <= now) return 0;
  return rec.count;
}

function noteFailure(ip) {
  const now = Date.now();
  if (failures.size > MAX_TRACKED) failures.clear();
  const rec = failures.get(ip);
  if (!rec || rec.resetAt <= now) {
    failures.set(ip, { count: 1, resetAt: now + FAILURE_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

function penaltyMs(ip) {
  return Math.min(4000, 600 + failureCount(ip) * 250);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

function wantsJson(request) {
  const contentType = request.headers.get('content-type') || '';
  const accept = request.headers.get('accept') || '';
  return contentType.includes('application/json') || accept.includes('application/json');
}

function asString(value) {
  return typeof value === 'string' ? value : '';
}

function privateHeaders(response) {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

function loginRedirect(request, errorCode, nextPath) {
  const url = request.nextUrl.clone();
  url.pathname = '/territory/login';
  url.search = '';
  url.searchParams.set('error', errorCode);
  if (nextPath && nextPath !== '/territory') url.searchParams.set('next', nextPath);
  return privateHeaders(NextResponse.redirect(url, 303));
}

async function readCredentials(request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const body = await request.json();
    return {
      username: asString(body?.username),
      password: asString(body?.password),
      next: asString(body?.next),
    };
  }

  const form = await request.formData();
  return {
    username: asString(form.get('username')),
    password: asString(form.get('password')),
    next: asString(form.get('next')),
  };
}

export async function POST(request) {
  const json = wantsJson(request);

  if (!originAllowed(request)) {
    return privateHeaders(NextResponse.json({ error: 'Invalid request.' }, { status: 403 }));
  }

  let credentials;
  try {
    credentials = await readCredentials(request);
  } catch {
    if (json) {
      return privateHeaders(NextResponse.json({ error: 'Invalid request.' }, { status: 400 }));
    }
    return loginRedirect(request, 'invalid', '/territory');
  }

  const nextPath = sanitizeNext(credentials.next);

  if (!getSessionSecretKey()) {
    console.error('Territory auth refused: TERRITORY_SESSION_SECRET is missing or shorter than 32 bytes');
    if (json) {
      return privateHeaders(NextResponse.json({ error: 'Territory access is unavailable.' }, { status: 503 }));
    }
    return loginRedirect(request, 'unavailable', nextPath);
  }

  const result = await authenticateTerritoryUser(credentials.username, credentials.password);

  if (!result.ok && result.reason === 'misconfigured') {
    console.error(`Territory auth refused: TERRITORY_USERS (${result.detail || 'invalid'})`);
    if (json) {
      return privateHeaders(NextResponse.json({ error: 'Territory access is unavailable.' }, { status: 503 }));
    }
    return loginRedirect(request, 'unavailable', nextPath);
  }

  if (!result.ok) {
    const ip = clientIp(request);
    const wait = penaltyMs(ip);
    noteFailure(ip);
    await sleep(wait);
    if (json) {
      return privateHeaders(NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 }));
    }
    return loginRedirect(request, 'invalid', nextPath);
  }

  const token = await signTerritorySession(result.username);
  if (!token) {
    console.error('Territory auth refused: could not sign a session');
    if (json) {
      return privateHeaders(NextResponse.json({ error: 'Territory access is unavailable.' }, { status: 503 }));
    }
    return loginRedirect(request, 'unavailable', nextPath);
  }

  failures.delete(clientIp(request));

  const response = json
    ? NextResponse.json({ ok: true })
    : NextResponse.redirect(new URL(nextPath, request.nextUrl.origin), 303);
  response.cookies.set(TERRITORY_COOKIE, token, territoryCookieOptions());
  return privateHeaders(response);
}
