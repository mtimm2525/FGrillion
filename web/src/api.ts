/**
 * Where the API lives. In dev, Vite proxies /api (and WebSockets) to `wrangler dev`.
 * On GitHub Pages, VITE_API_URL is set at build time to the Worker's URL;
 * without it, the site runs in demo mode.
 */
const configured = import.meta.env.VITE_API_URL as string | undefined;

export const apiBase: string | null = import.meta.env.DEV ? '' : configured || null;

/** ws:// or wss:// URL for a room, derived from the API base. */
export function roomSocketUrl(room: string): string | null {
  if (apiBase === null) return null;
  const base = new URL(apiBase || window.location.origin);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname = `/api/rooms/${encodeURIComponent(room)}/ws`;
  return base.toString();
}

/** The link phones open: this site with the room in the query string. */
export function joinUrl(room: string): string {
  const url = new URL(import.meta.env.BASE_URL, window.location.origin);
  url.searchParams.set('room', room);
  return url.toString();
}
