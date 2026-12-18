import { describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';

describe('GET /api/health', () => {
  it('reports ok', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, game: 'FGrillion' });
  });

  it('allows only configured origins', async () => {
    const app = buildApp({ allowedOrigins: ['https://mtimm2525.github.io'] });
    const ok = await app.inject({ url: '/api/health', headers: { origin: 'https://mtimm2525.github.io' } });
    const bad = await app.inject({ url: '/api/health', headers: { origin: 'https://evil.example' } });
    expect(ok.headers['access-control-allow-origin']).toBe('https://mtimm2525.github.io');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});
