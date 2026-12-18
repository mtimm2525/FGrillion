import { describe, expect, it } from 'vitest';
import {
  LOCK_MS,
  MAX_FAILURES,
  checkPin,
  constantTimeEqual,
  freshPinState,
  pinFromRequest,
} from './pin-guard.ts';

describe('constantTimeEqual', () => {
  it.each([
    ['1234', '1234', true],
    ['1234', '1235', false],
    ['1234', '12345', false],
    ['', '', true],
    ['ü', 'u', false],
  ])('%s vs %s', (a, b, expected) => {
    expect(constantTimeEqual(a, b)).toBe(expected);
  });
});

describe('checkPin', () => {
  it('fails closed when no PIN is configured', () => {
    for (const expected of [undefined, '', '12']) {
      const r = checkPin(expected, '12', freshPinState(), 0);
      expect(r).toMatchObject({ ok: false, status: 503 });
    }
  });

  it('accepts the right PIN and resets failures', () => {
    const r = checkPin('4821', '4821', { failures: 3, lockedUntil: 0 }, 0);
    expect(r).toEqual({ ok: true, state: freshPinState() });
  });

  it('rejects a missing or wrong PIN', () => {
    expect(checkPin('4821', null, freshPinState(), 0)).toMatchObject({ ok: false, status: 401 });
    expect(checkPin('4821', '0000', freshPinState(), 0)).toMatchObject({
      ok: false,
      status: 401,
      state: { failures: 1 },
    });
  });

  it(`locks for ${LOCK_MS / 60_000} minutes after ${MAX_FAILURES} wrong PINs, even against the right one`, () => {
    let state = freshPinState();
    for (let i = 0; i < MAX_FAILURES; i++) state = checkPin('4821', 'nope', state, 1000).state;
    expect(state.lockedUntil).toBe(1000 + LOCK_MS);
    expect(checkPin('4821', '4821', state, 1000 + LOCK_MS - 1)).toMatchObject({ ok: false, status: 429 });
    expect(checkPin('4821', '4821', state, 1000 + LOCK_MS)).toMatchObject({ ok: true });
  });
});

describe('pinFromRequest', () => {
  it('reads a bearer token', () => {
    expect(pinFromRequest(new Request('http://x', { headers: { Authorization: 'Bearer 4821' } }))).toBe(
      '4821',
    );
    expect(pinFromRequest(new Request('http://x', { headers: { Authorization: 'Basic abc' } }))).toBeNull();
    expect(pinFromRequest(new Request('http://x'))).toBeNull();
  });
});
