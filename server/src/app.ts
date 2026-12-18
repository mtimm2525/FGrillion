import Fastify, { type FastifyInstance } from 'fastify';
import { GAME_NAME } from '@fgrillion/shared';

export interface AppOptions {
  /** Origins allowed to call the API from a browser (e.g. the GitHub Pages site). */
  allowedOrigins?: string[];
  logger?: boolean;
}

export function buildApp(opts: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: opts.logger ?? false });
  const allowed = new Set(opts.allowedOrigins ?? []);

  // Minimal CORS: echo back only origins we trust.
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin && allowed.has(origin)) {
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Vary', 'Origin');
    }
  });

  app.get('/api/health', async () => ({ ok: true, game: GAME_NAME }));

  return app;
}
