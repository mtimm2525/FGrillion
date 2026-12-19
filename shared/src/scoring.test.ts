import { describe, expect, it } from 'vitest';
import { normalize, rarityPoints, scoreRound, uniquePoints } from './scoring.ts';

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

describe('normalize', () => {
  it.each([
    ['Pepperoni', 'pepperoni'],
    ['  PEPPERONI!! ', 'pepperoni'],
    ['The Grill', 'grill'],
    ['a', 'a'],
    ["Nick's car", 'nicks car'],
    ['Nick’s cars', 'nicks car'],
    ['Crème brûlée', 'creme brulee'],
    ['mac & cheese', 'mac and cheese'],
    ['glass', 'glass'],
    ['bus', 'bus'],
    ['tacos', 'taco'],
    ['!!!', ''],
    ['', ''],
  ])('%j -> %j', (raw, expected) => {
    expect(normalize(raw)).toBe(expected);
  });
});

describe('scoreRound', () => {
  const plain = { aliases: [], overrides: [], multiplier: 1 };
  const ids = ['a', 'b', 'c', 'd'];
  const answers = (...texts: string[]) => texts.map((text, i) => ({ playerId: ids[i] ?? `p${i}`, text }));

  it('scores by rarity among non-blank answers, most common first', () => {
    const r = scoreRound(plain, answers('Taco', 'tacos', 'Pizza', ''), ids);
    expect(r.groups.map((g) => [g.display, g.playerIds.length, g.points])).toEqual([
      ['Taco', 2, 58],
      ['Pizza', 1, 200], // unique: 100*log2(4 players)
    ]);
    expect(r.points).toEqual({ a: 58, b: 58, c: 200, d: 0 });
  });

  it('merges alias groups and shows the first alias', () => {
    const p = { ...plain, aliases: [['The Civic', "Nick's car"]] };
    const r = scoreRound(p, answers('nicks car', 'civic', 'boat'), ids);
    expect(r.groups[0]).toMatchObject({ display: 'The Civic', playerIds: ['a', 'b'] });
  });

  it.each([
    [{ kind: 'fixed', answer: 'taco', points: 300 } as const, 300],
    [{ kind: 'bonus', answer: 'taco', points: 50 } as const, 108],
    [{ kind: 'bonus', answer: 'taco', points: -500 } as const, 0],
    [{ kind: 'multiplier', answer: 'taco', factor: 2 } as const, 116],
    [{ kind: 'invalid', answer: 'taco' } as const, 0],
  ])('applies override %j', (override, expected) => {
    const r = scoreRound({ ...plain, overrides: [override] }, answers('Tacos', 'taco', 'pizza'), ids);
    expect(r.points.a).toBe(expected);
    expect(r.groups[0]?.override).toBe(override.kind);
  });

  it('resolves overrides through aliases', () => {
    const p = {
      ...plain,
      aliases: [['Civic', 'nicks car']],
      overrides: [{ kind: 'invalid' as const, answer: 'civic' }],
    };
    expect(scoreRound(p, answers("Nick's car", 'boat'), ids).points.a).toBe(0);
  });

  it('applies the prompt multiplier last', () => {
    const r = scoreRound({ ...plain, multiplier: 2 }, answers('x', 'y'), ids);
    expect(r.points.a).toBe(400); // unique (200) x2
  });

  it.each([
    ['a solo test', ['me'], 100],
    ['the only answer among 10 players', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], 332],
  ])('gives a unique answer the most points: %s', (_, players, expected) => {
    const r = scoreRound(plain, [{ playerId: players[0]!, text: 'something' }], players);
    expect(r.points[players[0]!]).toBe(expected);
    expect(uniquePoints(players.length)).toBe(expected);
  });

  it('ranks answers by rarity: unique > rarer > most common', () => {
    const players = ['a', 'b', 'c', 'd', 'e', 'f'];
    const texts = ['x', 'x', 'x', 'y', 'y', 'z'];
    const r = scoreRound(
      plain,
      texts.map((text, i) => ({ playerId: players[i]!, text })),
      players,
    );
    const by = Object.fromEntries(r.groups.map((g) => [g.display, g.points]));
    expect(by.z).toBeGreaterThan(by.y!);
    expect(by.y).toBeGreaterThan(by.x!);
    // Everyone agreeing scores 0.
    expect(scoreRound(plain, answers('same', 'same'), ['a', 'b']).points).toEqual({ a: 0, b: 0 });
  });

  it('handles a round where nobody answered', () => {
    expect(scoreRound(plain, [], ids)).toEqual({ groups: [], points: { a: 0, b: 0, c: 0, d: 0 } });
  });

  it('on onlyListed prompts, scores unlisted answers 0 and leaves them out of N', () => {
    const p = {
      ...plain,
      onlyListed: true,
      aliases: [['Caleb Williams', 'caleb', 'williams'], ['DJ Moore']],
    };
    const r = scoreRound(p, answers('Caleb', 'williams', 'DJ Moore', 'my cousin'), ids);
    // N = 3 listed answers, not 4 (shared answers); unique is the 4-player max.
    expect(r.points).toEqual({ a: 58, b: 58, c: 200, d: 0 });
    expect(r.groups.at(-1)).toMatchObject({ display: 'my cousin', points: 0, override: 'unlisted' });
  });
});
