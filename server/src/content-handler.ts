import { contentHash, validateContent, type Content } from '@fgrillion/shared';
import { checkPin, freshPinState, pinFromRequest, type PinState } from './pin-guard.ts';

/** The slice of Durable Object storage this handler uses, so tests can pass a Map. */
export interface KeyValue {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

export interface ContentDeps {
  storage: KeyValue;
  adminPin: string | undefined;
  now: () => number;
}

export const MAX_CONTENT_BYTES = 256 * 1024;

export interface StoredContent {
  content: Content;
  sha256: string;
  uploadedAt: number;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * GET: public status (loaded?, prompt count, commitment hash). Never the content itself.
 * PUT: replace the room's content. Needs the admin PIN.
 */
export async function handleContent(request: Request, deps: ContentDeps): Promise<Response> {
  if (request.method === 'GET') {
    const stored = await deps.storage.get<StoredContent>('content');
    return json(
      stored
        ? {
            loaded: true,
            prompts: stored.content.prompts.length,
            sha256: stored.sha256,
            uploadedAt: stored.uploadedAt,
          }
        : { loaded: false },
    );
  }
  if (request.method !== 'PUT') return json({ error: 'method not allowed' }, 405);

  const pinState = (await deps.storage.get<PinState>('pinGuard')) ?? freshPinState();
  const auth = checkPin(deps.adminPin, pinFromRequest(request), pinState, deps.now());
  await deps.storage.put('pinGuard', auth.state);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_CONTENT_BYTES)
    return json({ error: 'content too large' }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: 'body is not JSON' }, 400);
  }
  const result = validateContent(raw);
  if (!result.ok) return json({ error: 'invalid content', details: result.errors }, 422);

  const stored: StoredContent = {
    content: result.content,
    sha256: await contentHash(result.content),
    uploadedAt: deps.now(),
  };
  await deps.storage.put('content', stored);
  return json({ ok: true, prompts: stored.content.prompts.length, sha256: stored.sha256 });
}
