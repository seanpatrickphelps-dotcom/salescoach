const BASE = 'https://territory.invalid';

/**
 * Only allow a same-site path back under /territory, never the login page
 * and never an off-site URL.
 */
export function sanitizeNext(value) {
  if (typeof value !== 'string') return '/territory';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return '/territory';
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/territory';
  if (trimmed.includes('\\') || trimmed.includes('://')) return '/territory';

  let url;
  try {
    url = new URL(trimmed, BASE);
  } catch {
    return '/territory';
  }

  if (url.origin !== BASE) return '/territory';

  const path = url.pathname;
  if (path !== '/territory' && !path.startsWith('/territory/')) return '/territory';
  if (path === '/territory/login' || path.startsWith('/territory/login/')) return '/territory';

  return path + url.search;
}
