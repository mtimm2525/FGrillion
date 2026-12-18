/**
 * Where the API lives. In dev, Vite proxies /api to the local server.
 * On GitHub Pages, set VITE_API_URL at build time to the homelab's HTTPS URL;
 * without it, the site runs in demo mode.
 */
const configured = import.meta.env.VITE_API_URL as string | undefined;

export const apiBase: string | null = import.meta.env.DEV ? '' : (configured ?? null);

export type Health = { ok: boolean; game: string };

export async function fetchHealth(signal?: AbortSignal): Promise<Health | null> {
  if (apiBase === null) return null;
  const res = await fetch(`${apiBase}/api/health`, signal ? { signal } : {});
  if (!res.ok) throw new Error(`health check failed: ${res.status}`);
  return (await res.json()) as Health;
}
