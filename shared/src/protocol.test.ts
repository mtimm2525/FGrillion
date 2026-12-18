import { describe, expect, it } from 'vitest';
import { parseClientMessage, parseServerMessage } from './protocol.ts';

describe('protocol parsing', () => {
  it.each([
    ['{"type":"ping"}', { type: 'ping' }],
    ['{"type":"join","name":"Nick"}', { type: 'join', name: 'Nick' }],
    ['{"type":"host","pin":"2255"}', { type: 'host', pin: '2255' }],
    ['{"type":"answer","text":"tacos"}', { type: 'answer', text: 'tacos' }],
    ['{"type":"control","action":"advance"}', { type: 'control', action: 'advance' }],
  ])('accepts %s', (raw, expected) => {
    expect(parseClientMessage(raw)).toEqual(expected);
  });

  it.each([
    'not json',
    '{}',
    '{"type":"nope"}',
    '[]',
    'null',
    '{"type":"control","action":"win"}',
    `{"type":"answer","text":"${'x'.repeat(201)}"}`,
  ])('rejects %s', (raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });

  it('validates server messages', () => {
    expect(parseServerMessage('{"type":"hosted","hostToken":"t"}')).toEqual({
      type: 'hosted',
      hostToken: 't',
    });
    expect(parseServerMessage('{"type":"state","view":null}')).toBeNull();
    expect(parseServerMessage('{"type":"presence","connected":1}')).toBeNull();
  });
});
