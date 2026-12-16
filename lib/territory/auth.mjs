import { readTerritoryDirectory } from './users.mjs';
import {
  burnTerritoryPasswordCheck,
  parseTerritoryHash,
  verifyTerritoryPassword,
} from './password.mjs';

/**
 * Check a username and password against TERRITORY_USERS.
 * Returns { ok: true, username } or { ok: false, reason: 'invalid' | 'misconfigured' }.
 * Misconfiguration never falls through to success.
 */
export async function authenticateTerritoryUser(username, password) {
  const directory = readTerritoryDirectory();
  if (!directory.ok) {
    return { ok: false, reason: 'misconfigured', detail: directory.reason };
  }

  for (const user of directory.users) {
    if (!parseTerritoryHash(user.hash)) {
      return { ok: false, reason: 'misconfigured', detail: 'bad-hash' };
    }
  }

  const cost = parseTerritoryHash(directory.users[0].hash);
  const trimmed = typeof username === 'string' ? username.trim() : '';
  const candidate = typeof password === 'string' ? password : '';
  const missing = !trimmed || !candidate;
  const tooLong = trimmed.length > 320 || candidate.length > 1024;

  if (missing || tooLong) {
    await burnTerritoryPasswordCheck(candidate, cost);
    return { ok: false, reason: 'invalid' };
  }

  let matched = null;
  const key = trimmed.toLowerCase();
  for (const user of directory.users) {
    if (user.username.toLowerCase() === key) matched = user;
  }

  let passwordOk = false;
  try {
    passwordOk = matched
      ? await verifyTerritoryPassword(candidate, matched.hash)
      : await burnTerritoryPasswordCheck(candidate, cost);
  } catch (err) {
    console.error(`Territory auth error: ${err instanceof Error ? err.message : 'unknown error'}`);
    return { ok: false, reason: 'invalid' };
  }

  if (!matched || !passwordOk) return { ok: false, reason: 'invalid' };
  return { ok: true, username: matched.username };
}
