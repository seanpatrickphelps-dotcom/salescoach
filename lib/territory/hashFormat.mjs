/**
 * Structural parser for territory password hashes.
 *
 * Format (dollar-separated, no spaces):
 *   scrypt$v1$<N>$<r>$<p>$<keylen>$<saltBase64url>$<hashBase64url>
 *
 * This module is Edge-safe: it does not touch Node crypto. Cryptographic
 * verification lives in password.mjs and must accept every string this
 * parser accepts when the base64url is canonical.
 *
 * Bounds match scripts/hash-territory-password.mjs:
 *   N is a power of two from 16384 through 131072 (the script writes 131072)
 *   r = 8, p = 1, keylen = 32
 *   salt is 16–32 bytes, hash is 32 bytes, both unpadded base64url
 */

const HASH_RE = /^scrypt\$v1\$(\d+)\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/;

function isPowerOfTwo(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

function unpaddedBase64UrlLength(bytes) {
  return Math.ceil((bytes * 8) / 6);
}

export function parseTerritoryHashFields(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 512) return null;
  const match = HASH_RE.exec(encoded);
  if (!match) return null;

  const N = Number(match[1]);
  const r = Number(match[2]);
  const p = Number(match[3]);
  const keylen = Number(match[4]);
  const salt = match[5];
  const hash = match[6];

  if (![N, r, p, keylen].every((n) => Number.isSafeInteger(n))) return null;
  if (!isPowerOfTwo(N) || N < 16384 || N > 131072) return null;
  if (r !== 8 || p !== 1 || keylen !== 32) return null;
  // OpenSSL scrypt memory is about 128 * N * r bytes. Cap at 128 MiB.
  if (128 * N * r > 128 * 1024 * 1024) return null;
  if (salt.length < unpaddedBase64UrlLength(16) || salt.length > unpaddedBase64UrlLength(32)) return null;
  if (hash.length !== unpaddedBase64UrlLength(keylen)) return null;

  return { N, r, p, keylen, salt, hash };
}
