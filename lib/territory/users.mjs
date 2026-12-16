/**
 * Reads TERRITORY_USERS. Edge-safe (no Node crypto).
 *
 * Env value is a JSON array:
 *   [{"username":"sean","hash":"scrypt$v1$..."}]
 *
 * `username` may be a short name or an email. Matching is case-insensitive.
 * A missing, empty, or invalid value fails closed.
 */

import { parseTerritoryHashFields } from './hashFormat.mjs';

const MAX_USERS = 50;

export function readTerritoryDirectory(raw = process.env.TERRITORY_USERS) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { ok: false, reason: 'missing' };
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'invalid-json' };
  }

  if (!Array.isArray(data) || data.length === 0) {
    return { ok: false, reason: 'empty' };
  }
  if (data.length > MAX_USERS) {
    return { ok: false, reason: 'too-many' };
  }

  const users = [];
  const seen = new Set();

  for (let i = 0; i < data.length; i++) {
    const entry = data[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, reason: 'bad-entry' };
    }

    const username = typeof entry.username === 'string' ? entry.username.trim() : '';
    const hash = typeof entry.hash === 'string' ? entry.hash.trim() : '';

    if (!username || username.length > 320 || /[\u0000-\u001F\u007F]/.test(username)) {
      return { ok: false, reason: 'bad-entry' };
    }
    if (!parseTerritoryHashFields(hash)) {
      return { ok: false, reason: 'bad-hash' };
    }

    const key = username.toLowerCase();
    if (seen.has(key)) return { ok: false, reason: 'duplicate' };
    seen.add(key);
    users.push({ username, hash });
  }

  return { ok: true, users };
}

export function sessionUserStillAllowed(username) {
  if (typeof username !== 'string' || !username) return false;
  const directory = readTerritoryDirectory();
  if (!directory.ok) return false;
  const key = username.toLowerCase();
  return directory.users.some((user) => user.username.toLowerCase() === key);
}
