import { parseServerMessage, type ServerMessage } from '@fgrillion/shared';

/**
 * Where the API lives. In dev, Vite proxies /api (and WebSockets) to `wrangler dev`.
 * On GitHub Pages, VITE_API_URL is set at build time to the Worker's URL;
 * without it, the site runs in demo mode.
 */
const configured = import.meta.env.VITE_API_URL as string | undefined;

export const apiBase: string | null = import.meta.env.DEV ? '' : configured || null;

export type Health = { ok: boolean; game: string };

export async function fetchHealth(signal?: AbortSignal): Promise<Health | null> {
  if (apiBase === null) return null;
  const res = await fetch(`${apiBase}/api/health`, signal ? { signal } : {});
  if (!res.ok) throw new Error(`health check failed: ${res.status}`);
  return (await res.json()) as Health;
}

/** ws:// or wss:// URL for a room, derived from the API base. */
export function roomSocketUrl(room: string): string | null {
  if (apiBase === null) return null;
  const base = new URL(apiBase || window.location.origin);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  base.pathname = `/api/rooms/${encodeURIComponent(room)}/ws`;
  return base.toString();
}

/** Open a room socket and hand every valid server message to `onMessage`. Returns a close function. */
export function connectRoom(room: string, onMessage: (msg: ServerMessage) => void): () => void {
  const url = roomSocketUrl(room);
  if (!url) return () => {};
  const ws = new WebSocket(url);
  ws.addEventListener('message', (e) => {
    if (typeof e.data !== 'string') return;
    const msg = parseServerMessage(e.data);
    if (msg) onMessage(msg);
  });
  return () => ws.close();
}
