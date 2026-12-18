/** Admin PIN check with a lockout, so a 4–6 digit PIN can't be brute-forced. */

export const MAX_FAILURES = 5;
export const LOCK_MS = 10 * 60_000;
export const MIN_PIN_LENGTH = 4;

export interface PinState {
  failures: number;
  lockedUntil: number;
}

export const freshPinState = (): PinState => ({ failures: 0, lockedUntil: 0 });

export type PinResult =
  { ok: true; state: PinState } | { ok: false; status: 401 | 429 | 503; error: string; state: PinState };

/** Compares in time that depends only on the lengths, not on where the strings differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function checkPin(
  expected: string | undefined,
  given: string | null,
  state: PinState,
  now: number,
): PinResult {
  if (!expected || expected.length < MIN_PIN_LENGTH) {
    // Fail closed: with no PIN configured, nobody is admin.
    return { ok: false, status: 503, error: 'admin PIN is not configured', state };
  }
  if (now < state.lockedUntil) {
    return { ok: false, status: 429, error: 'too many wrong PINs; try again later', state };
  }
  if (given !== null && constantTimeEqual(expected, given)) {
    return { ok: true, state: freshPinState() };
  }
  const failures = state.failures + 1;
  const next =
    failures >= MAX_FAILURES ? { failures: 0, lockedUntil: now + LOCK_MS } : { failures, lockedUntil: 0 };
  return { ok: false, status: 401, error: 'wrong PIN', state: next };
}

/** Reads `Authorization: Bearer <pin>`. */
export function pinFromRequest(request: Request): string | null {
  const header = request.headers.get('Authorization');
  const match = header?.match(/^Bearer (.+)$/);
  return match?.[1] ?? null;
}
