import { describe, expect, it } from 'vitest';
import example from '../../content/example.ts';
import { Content, contentHash, ringOfFireAt, validateContent } from './content.ts';

const minimal = { version: 1, prompts: [{ id: 'p1', text: 'Name a thing.' }] };

describe('content schema', () => {
  it('accepts the committed example', () => {
    expect(validateContent(example).ok).toBe(true);
  });

  it('fills in defaults', () => {
    const c = Content.parse(minimal);
    expect(c.prompts[0]).toMatchObject({
      timeLimitSec: 25,
      multiplier: 1,
      aliases: [],
      onlyListed: false,
      overrides: [],
    });
    expect(c.depth.ringOfFire).toBe(0.7);
  });

  it.each([
    ['no prompts', { version: 1, prompts: [] }],
    ['wrong version', { ...minimal, version: 2 }],
    ['bad id', { version: 1, prompts: [{ id: 'Bad Id', text: 'Name a thing.' }] }],
    ['blank alias', { version: 1, prompts: [{ id: 'p', text: 'Name a thing.', aliases: [['a', '  ']] }] }],
    ['empty alias group', { version: 1, prompts: [{ id: 'p', text: 'Name a thing.', aliases: [[]] }] }],
    [
      'onlyListed with no list',
      { version: 1, prompts: [{ id: 'p', text: 'Name a thing.', onlyListed: true }] },
    ],
    ['ringOfFire out of range', { ...minimal, depth: { ringOfFire: 1.5 } }],
    [
      'alias in two groups',
      {
        version: 1,
        prompts: [
          {
            id: 'p',
            text: 'Name a thing.',
            aliases: [
              ['a', 'b'],
              ['B', 'c'],
            ],
          },
        ],
      },
    ],
    [
      'two overrides for one answer',
      {
        version: 1,
        prompts: [
          {
            id: 'p',
            text: 'Name a thing.',
            overrides: [
              { kind: 'invalid', answer: 'x' },
              { kind: 'fixed', answer: 'X ', points: 5 },
            ],
          },
        ],
      },
    ],
    ['duplicate prompt ids', { version: 1, prompts: [minimal.prompts[0], minimal.prompts[0]] }],
    [
      'unknown override kind',
      {
        version: 1,
        prompts: [{ id: 'p', text: 'Name a thing.', overrides: [{ kind: 'double', answer: 'x' }] }],
      },
    ],
  ])('rejects %s', (_name, raw) => {
    const result = validateContent(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });

  it('hashes deterministically and changes when content changes', async () => {
    const a = Content.parse(minimal);
    const b = Content.parse({ ...minimal, depth: { ringOfFire: 0.5 } });
    expect(await contentHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(await contentHash(a)).toBe(await contentHash(Content.parse(minimal)));
    expect(await contentHash(a)).not.toBe(await contentHash(b));
  });

  it('places the Ring of Fire relative to the max possible score', () => {
    const c = Content.parse({
      version: 1,
      prompts: [
        { id: 'a', text: 'Name a thing.' },
        { id: 'b', text: 'Name a thing.', multiplier: 2 },
      ],
      depth: { ringOfFire: 0.5 },
    });
    // 8 players: a unique answer is 300 points; max = 300 + 600 = 900.
    expect(ringOfFireAt(c, 8)).toBe(450);
    // More players make unique answers worth more, so the ring moves down with them.
    expect(ringOfFireAt(c, 16)).toBe(600);
    expect(ringOfFireAt(c, 1)).toBe(ringOfFireAt(c, 2));
  });
});
