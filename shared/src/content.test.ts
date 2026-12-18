import { describe, expect, it } from 'vitest';
import example from '../../content/example.ts';
import { Content, contentHash, validateContent } from './content.ts';

const minimal = { version: 1, prompts: [{ id: 'p1', text: 'Name a thing.' }] };

describe('content schema', () => {
  it('accepts the committed example', () => {
    expect(validateContent(example).ok).toBe(true);
  });

  it('fills in defaults', () => {
    const c = Content.parse(minimal);
    expect(c.prompts[0]).toMatchObject({ timeLimitSec: 25, multiplier: 1, aliases: [], overrides: [] });
    expect(c.depth.pointsToBottom).toBe(2000);
  });

  it.each([
    ['no prompts', { version: 1, prompts: [] }],
    ['wrong version', { ...minimal, version: 2 }],
    ['bad id', { version: 1, prompts: [{ id: 'Bad Id', text: 'Name a thing.' }] }],
    ['blank alias', { version: 1, prompts: [{ id: 'p', text: 'Name a thing.', aliases: [['a', '  ']] }] }],
    ['one-item alias group', { version: 1, prompts: [{ id: 'p', text: 'Name a thing.', aliases: [['a']] }] }],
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
    const b = Content.parse({ ...minimal, depth: { pointsToBottom: 3000 } });
    expect(await contentHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(await contentHash(a)).toBe(await contentHash(Content.parse(minimal)));
    expect(await contentHash(a)).not.toBe(await contentHash(b));
  });
});
