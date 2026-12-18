import { describe, expect, it, vi } from 'vitest';
import { createApp, type AppEnv } from './app.ts';

function fakeEnv() {
  const roomFetch = vi.fn(async () => new Response('to the room', { status: 200 }));
  const env: AppEnv = {
    ALLOWED_ORIGINS: 'https://mtimm2525.github.io,http://localhost:5173',
    GAME_ROOM: {
      idFromName: (name) => `id:${name}`,
      get: () => ({ fetch: roomFetch }),
    },
  };
  return { env, roomFetch };
}

describe('worker routes', () => {
  it('reports health', async () => {
    const { env } = fakeEnv();
    const res = await createApp().request('/api/health', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, game: 'FGrillion' });
  });

  it('allows only configured origins', async () => {
    const { env } = fakeEnv();
    const app = createApp();
    const ok = await app.request('/api/health', { headers: { Origin: 'https://mtimm2525.github.io' } }, env);
    const bad = await app.request('/api/health', { headers: { Origin: 'https://evil.example' } }, env);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://mtimm2525.github.io');
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('forwards WebSocket upgrades to the room', async () => {
    const { env, roomFetch } = fakeEnv();
    const res = await createApp().request('/api/rooms/fg/ws', { headers: { Upgrade: 'websocket' } }, env);
    expect(res.status).toBe(200);
    expect(roomFetch).toHaveBeenCalledOnce();
  });

  it('rejects non-upgrade requests and bad room ids', async () => {
    const { env, roomFetch } = fakeEnv();
    const app = createApp();
    expect((await app.request('/api/rooms/fg/ws', {}, env)).status).toBe(426);
    expect((await app.request('/api/rooms/BAD!/ws', { headers: { Upgrade: 'websocket' } }, env)).status).toBe(
      400,
    );
    expect(roomFetch).not.toHaveBeenCalled();
  });

  it('forwards content requests to the room', async () => {
    const { env, roomFetch } = fakeEnv();
    const app = createApp();
    expect((await app.request('/api/rooms/fg/content', {}, env)).status).toBe(200);
    expect((await app.request('/api/rooms/fg/content', { method: 'PUT', body: '{}' }, env)).status).toBe(200);
    expect((await app.request('/api/rooms/fg/content', { method: 'POST' }, env)).status).toBe(404);
    expect((await app.request('/api/rooms/BAD!/content', {}, env)).status).toBe(400);
    expect(roomFetch).toHaveBeenCalledTimes(2);
  });

  it('rejects WebSockets from other websites', async () => {
    const { env, roomFetch } = fakeEnv();
    const ws = (origin: string) => ({ headers: { Upgrade: 'websocket', Origin: origin } });
    const app = createApp();
    expect((await app.request('/api/rooms/fg/ws', ws('https://evil.example'), env)).status).toBe(403);
    expect((await app.request('/api/rooms/fg/ws', ws('https://mtimm2525.github.io'), env)).status).toBe(200);
    expect(roomFetch).toHaveBeenCalledOnce();
  });
});
