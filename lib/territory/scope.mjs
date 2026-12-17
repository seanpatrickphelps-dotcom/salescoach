/**
 * Optional per-user state limits. TERRITORY_USER_SCOPES is server-only JSON:
 * {"alex":{"states":["OH"]}}
 * Usernames are matched in lowercase. State codes are stored uppercase.
 * A user who is not listed, or a missing/blank variable, is unrestricted.
 */

export class ScopeConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScopeConfigError';
  }
}

function stateCode(value) {
  return String(value || '').trim().toUpperCase();
}

export function allowedStatesFor(username, raw = process.env.TERRITORY_USER_SCOPES) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ScopeConfigError('TERRITORY_USER_SCOPES is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ScopeConfigError('TERRITORY_USER_SCOPES must be a JSON object.');
  }
  const key = String(username || '').trim().toLowerCase();
  if (!key || !Object.prototype.hasOwnProperty.call(parsed, key)) return null;
  const entry = parsed[key];
  const states = entry && !Array.isArray(entry) ? entry.states : null;
  if (!Array.isArray(states)) {
    throw new ScopeConfigError('Each listed user needs a states array.');
  }
  const codes = [];
  for (const code of states) {
    const norm = stateCode(code);
    if (!/^[A-Z]{2}$/.test(norm)) {
      throw new ScopeConfigError('State codes must be 2 letters.');
    }
    if (!codes.includes(norm)) codes.push(norm);
  }
  return codes;
}

export function stateAllowed(state, allowedStates) {
  if (!allowedStates) return true;
  return allowedStates.includes(stateCode(state));
}

export function filterRowsByState(rows, allowedStates) {
  if (!allowedStates) return rows;
  return rows.filter((row) => stateAllowed(row?.state, allowedStates));
}
