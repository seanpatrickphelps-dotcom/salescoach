/**
 * Signed territory session cookie.
 *
 * HS256 JWT (jose). Payload is not encrypted; it carries only the username,
 * a purpose claim, and expiry. The signing key is TERRITORY_SESSION_SECRET
 * and must be at least 32 bytes of UTF-8. A missing or short secret fails closed.
 */

import { jwtVerify, SignJWT } from 'jose';
import { sessionUserStillAllowed } from './users.mjs';

export const TERRITORY_COOKIE = 'territory_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const ISSUER = 'territory';
const AUDIENCE = 'territory';

export function getSessionSecretKey() {
  const secret = process.env.TERRITORY_SESSION_SECRET;
  if (!secret) return null;
  const key = new TextEncoder().encode(secret);
  if (key.length < 32) return null;
  return key;
}

export function territoryCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export async function signTerritorySession(username) {
  const key = getSessionSecretKey();
  if (!key || typeof username !== 'string' || !username) return null;

  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  return new SignJWT({ purpose: 'territory' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(username)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
}

export async function verifyTerritorySession(token) {
  const key = getSessionSecretKey();
  if (!key || typeof token !== 'string' || !token) return null;

  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
      clockTolerance: 5,
    });
    if (payload.purpose !== 'territory') return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    if (!sessionUserStillAllowed(payload.sub)) return null;
    return { username: payload.sub };
  } catch {
    return null;
  }
}
