export type Route = { page: 'catalog' } | { page: 'battle'; id: string; query?: string } | { page: 'not-found'; hash: string };

export const CATALOG_HREF = '#/';
export const battleHref = (id: string): string => `#/battle/${encodeURIComponent(id)}`;

/** A non-canon variation of a battle; each roll after the first draws new chances. */
export const whatIfHref = (id: string, whatIf: string, roll = 0): string => `${battleHref(id)}?what=${encodeURIComponent(whatIf)}${roll ? `&roll=${roll}` : ''}`;
export function parseWhatIf(query: string): { whatIf: string | null; roll: number } {
  const q = new URLSearchParams(query);
  const roll = Number(q.get('roll') ?? 0);
  return { whatIf: q.get('what'), roll: Number.isInteger(roll) && roll > 0 && roll < 10_000 ? roll : 0 };
}

export function parseRoute(hash: string): Route {
  if (hash === '' || hash === '#' || hash === '#/') return { page: 'catalog' };
  const m = /^#\/battle\/([^/?]+)(?:\?(.*))?$/.exec(hash);
  if (m) return { page: 'battle', id: decodeURIComponent(m[1]), ...(m[2] ? { query: m[2] } : {}) };
  return { page: 'not-found', hash };
}

/** Calls fn now and on every hash change. */
export function onRouteChange(fn: (r: Route) => void): () => void {
  const handler = () => fn(parseRoute(window.location.hash));
  window.addEventListener('hashchange', handler);
  handler();
  return () => window.removeEventListener('hashchange', handler);
}
