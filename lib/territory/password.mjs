/**
 * scrypt password hashes for the territory planner.
 *
 * Hash string format (see also scripts/hash-territory-password.mjs):
 *   scrypt$v1$<N>$<r>$<p>$<keylen>$<saltBase64url>$<hashBase64url>
 *
 * Produced with Node crypto.scrypt:
 *   cost N = 131072, blockSize r = 8, parallelization p = 1, keylen = 32
 *   16-byte random salt, maxmem 256 MiB
 *   salt and derived key are unpadded base64url
 *
 * Verification compares derived keys with crypto.timingSafeEqual.
 */

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { parseTerritoryHashFields } from './hashFormat.mjs';

const scryptAsync = promisify(scrypt);

export const SCRYPT_DEFAULTS = Object.freeze({
  N: 131072,
  r: 8,
  p: 1,
  keylen: 32,
});

const MAXMEM = 256 * 1024 * 1024;
const UNKNOWN_USER_SALT = Buffer.from('cwp-territory-unknown-user!!');

function scryptOptions(params) {
  return {
    cost: params.N,
    blockSize: params.r,
    parallelization: params.p,
    maxmem: MAXMEM,
  };
}

async function derive(password, params) {
  return scryptAsync(password, params.salt, params.keylen, scryptOptions(params));
}

export function parseTerritoryHash(encoded) {
  const fields = parseTerritoryHashFields(encoded);
  if (!fields) return null;

  const salt = Buffer.from(fields.salt, 'base64url');
  const hash = Buffer.from(fields.hash, 'base64url');
  if (salt.length < 16 || salt.length > 32 || hash.length !== fields.keylen) return null;
  if (salt.toString('base64url') !== fields.salt) return null;
  if (hash.toString('base64url') !== fields.hash) return null;

  return {
    N: fields.N,
    r: fields.r,
    p: fields.p,
    keylen: fields.keylen,
    salt,
    hash,
  };
}

export async function hashTerritoryPassword(password, params = SCRYPT_DEFAULTS) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string');
  }
  if (password.length > 1024) {
    throw new Error('Password is too long');
  }

  const salt = randomBytes(16);
  const derived = await derive(password, {
    N: params.N,
    r: params.r,
    p: params.p,
    keylen: params.keylen,
    salt,
  });

  return [
    'scrypt',
    'v1',
    String(params.N),
    String(params.r),
    String(params.p),
    String(params.keylen),
    salt.toString('base64url'),
    derived.toString('base64url'),
  ].join('$');
}

export async function verifyTerritoryPassword(password, encoded) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 1024) {
    return false;
  }

  const parsed = parseTerritoryHash(encoded);
  if (!parsed) return false;

  let derived;
  try {
    derived = await derive(password, parsed);
  } catch (err) {
    console.error(`Territory password check failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    return false;
  }

  if (!Buffer.isBuffer(derived) || derived.length !== parsed.hash.length) return false;
  return timingSafeEqual(derived, parsed.hash);
}

/**
 * Spend the same scrypt cost as a real check so unknown usernames are not
 * faster than known ones. The result is discarded; this never accepts.
 */
export async function burnTerritoryPasswordCheck(password, params) {
  const material = typeof password === 'string' && password.length > 0
    ? password.slice(0, 1024)
    : ' ';
  const derived = await derive(material, {
    N: params.N,
    r: params.r,
    p: params.p,
    keylen: params.keylen,
    salt: UNKNOWN_USER_SALT,
  });
  const sink = Buffer.alloc(params.keylen, 1);
  if (derived.length === sink.length) timingSafeEqual(derived, sink);
  return false;
}
