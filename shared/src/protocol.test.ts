import { describe, expect, it } from 'vitest';
import { parseClientMessage, parseServerMessage } from './protocol.ts';

describe('protocol parsing', () => {
  it('accepts a valid client message', () => {
    expect(parseClientMessage('{"type":"ping"}')).toEqual({ type: 'ping' });
  });

  it.each(['not json', '{}', '{"type":"nope"}', '[]', 'null'])('rejects %s', (raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });

  it('validates server messages', () => {
    expect(parseServerMessage('{"type":"presence","connected":3}')).toEqual({
      type: 'presence',
      connected: 3,
    });
    expect(parseServerMessage('{"type":"presence","connected":-1}')).toBeNull();
  });
});
