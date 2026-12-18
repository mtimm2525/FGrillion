import { describe, expect, it } from 'vitest';
import { rarityPoints } from './scoring.ts';

describe('rarityPoints', () => {
  it.each([
    [12, 12, 0],
    [12, 6, 100],
    [12, 3, 200],
    [12, 1, 358],
    [1, 1, 0],
  ])('total=%i count=%i -> %i', (total, count, expected) => {
    expect(rarityPoints(total, count)).toBe(expected);
  });

  it('is monotone: rarer answers never score less', () => {
    for (let c = 1; c < 15; c++) {
      expect(rarityPoints(15, c)).toBeGreaterThanOrEqual(rarityPoints(15, c + 1));
    }
  });

  it.each([
    [0, 0],
    [5, 0],
    [5, 6],
    [5.5, 2],
  ])('rejects total=%s count=%s', (total, count) => {
    expect(() => rarityPoints(total, count)).toThrow(RangeError);
  });
});
