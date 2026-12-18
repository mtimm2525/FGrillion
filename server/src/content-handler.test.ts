import { beforeEach, describe, expect, it } from 'vitest';
import { Content, contentHash } from '@fgrillion/shared';
import example from '../../content/example.ts';
import { handleContent, MAX_CONTENT_BYTES, type ContentDeps } from './content-handler.ts';
import { MAX_FAILURES } from './pin-guard.ts';

const PIN = '4821';

function memoryDeps(): ContentDeps {
  const map = new Map<string, unknown>();
  return {
    storage: {
      get: async <T>(k: string) => map.get(k) as T | undefined,
      put: async (k, v) => void map.set(k, v),
    },
    adminPin: PIN,
    now: () => 1_000,
  };
}

const put = (body: string, pin: string | null = PIN) =>
  new Request('http://room/content', {
    method: 'PUT',
    body,
    headers: pin === null ? {} : { Authorization: `Bearer ${pin}` },
  });
const get = () => new Request('http://room/content');

describe('content upload', () => {
  let deps: ContentDeps;
  beforeEach(() => {
    deps = memoryDeps();
  });

  it('reports nothing loaded at first', async () => {
    expect(await (await handleContent(get(), deps)).json()).toEqual({ loaded: false });
  });

  it('stores valid content and reports its hash, never the prompts', async () => {
    const res = await handleContent(put(JSON.stringify(example)), deps);
    expect(res.status).toBe(200);
    const sha256 = await contentHash(Content.parse(example));
    expect(await res.json()).toEqual({ ok: true, prompts: 7, sha256 });
    const status = await (await handleContent(get(), deps)).text();
    expect(JSON.parse(status)).toEqual({ loaded: true, prompts: 7, sha256, uploadedAt: 1_000 });
    expect(status).not.toContain('pizza');
  });

  it('rejects a missing or wrong PIN without storing anything', async () => {
    expect((await handleContent(put(JSON.stringify(example), null), deps)).status).toBe(401);
    expect((await handleContent(put(JSON.stringify(example), '0000'), deps)).status).toBe(401);
    expect(await (await handleContent(get(), deps)).json()).toEqual({ loaded: false });
  });

  it('locks out after repeated wrong PINs', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await handleContent(put('{}', 'nope'), deps);
    expect((await handleContent(put(JSON.stringify(example)), deps)).status).toBe(429);
  });

  it('fails closed with no PIN configured', async () => {
    deps.adminPin = undefined;
    expect((await handleContent(put(JSON.stringify(example)), deps)).status).toBe(503);
  });

  it('rejects bad bodies with useful errors', async () => {
    expect((await handleContent(put('not json'), deps)).status).toBe(400);
    const res = await handleContent(put(JSON.stringify({ version: 1, prompts: [] })), deps);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { details: string[] }).details[0]).toContain('prompts');
    expect((await handleContent(put('x'.repeat(MAX_CONTENT_BYTES + 1)), deps)).status).toBe(413);
  });

  it('rejects other methods', async () => {
    expect((await handleContent(new Request('http://room/content', { method: 'DELETE' }), deps)).status).toBe(
      405,
    );
  });
});
