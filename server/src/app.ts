import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { GAME_NAME } from '@fgrillion/shared';

/** The bindings this Worker needs. Kept minimal so tests can pass a fake. */
export interface AppEnv {
  ALLOWED_ORIGINS: string;
  GAME_ROOM: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

const ROOM_ID = /^[a-z0-9-]{1,32}$/;

export function createApp() {
  const app = new Hono<{ Bindings: AppEnv }>();

  app.use('/api/*', (c, next) =>
    cors({
      origin: (origin) => (c.env.ALLOWED_ORIGINS.split(',').includes(origin) ? origin : null),
    })(c, next),
  );

  app.get('/api/health', (c) => c.json({ ok: true, game: GAME_NAME }));

  // One Durable Object per room name; the room handles the WebSocket itself.
  app.get('/api/rooms/:room/ws', (c) => {
    const room = c.req.param('room');
    if (!ROOM_ID.test(room)) return c.json({ error: 'bad room id' }, 400);
    if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') {
      return c.json({ error: 'expected a WebSocket upgrade' }, 426);
    }
    const stub = c.env.GAME_ROOM.get(c.env.GAME_ROOM.idFromName(room));
    return stub.fetch(c.req.raw);
  });

  return app;
}
