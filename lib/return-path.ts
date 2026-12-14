const singlePages = new Set([
  'overview', 'forecast', 'history', 'calendar', 'decisions', 'projects',
  'plans', 'compare', 'stress', 'activity', 'settings', 'onboarding',
  'help', 'privacy', 'licenses',
]);
const detailPages = new Set(['plans', 'reports', 'decisions']);

export function isWorkspaceRoute(parts: string[]): boolean {
  if (parts.length === 1) return singlePages.has(parts[0]);
  return parts.length === 2 && detailPages.has(parts[0]) && /^[a-zA-Z0-9_-]{1,200}$/.test(parts[1]);
}

/** Auth can only return a browser to one of KEPLER's own workspace screens. */
export function safeReturnPath(value: unknown): string {
  const fallback = '/overview';
  if (typeof value !== 'string' || value.length > 2048 ||
      !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'https://kepler.invalid');
    if (url.origin !== 'https://kepler.invalid' || !isWorkspaceRoute(url.pathname.slice(1).split('/'))) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

export function workspaceSignInPath(next: string): string {
  return '/login?next=' + encodeURIComponent(safeReturnPath(next));
}
