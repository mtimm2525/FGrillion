import { z } from 'zod';

/**
 * Game content: the prompts, the answers that count as the same thing, and the
 * host's hand-set scores. The real file (content/fg.private.ts) is gitignored and
 * reaches the game room only through the PIN-protected upload.
 */

const answerText = z.string().trim().min(1).max(80);

/** Hand-set scoring for one answer, applied after frequency scoring. */
export const Override = z.discriminatedUnion('kind', [
  /** Worth exactly `points`, however many people said it. */
  z.object({ kind: z.literal('fixed'), answer: answerText, points: z.number().int().min(0).max(1000) }),
  /** Frequency score plus `points`. */
  z.object({ kind: z.literal('bonus'), answer: answerText, points: z.number().int().min(-1000).max(1000) }),
  /** Frequency score times `factor`. */
  z.object({ kind: z.literal('multiplier'), answer: answerText, factor: z.number().min(0).max(10) }),
  /** Scores 0 even if unique (wrong, joke-breaking, or off-limits). */
  z.object({ kind: z.literal('invalid'), answer: answerText }),
]);
export type Override = z.infer<typeof Override>;

/** Case- and space-insensitive key used only to catch duplicates while validating. */
const loose = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export const Prompt = z
  .object({
    /** Stable id, e.g. "broken-things". Used in logs and results, never shown as a spoiler. */
    id: z.string().regex(/^[a-z0-9-]{1,40}$/, 'lowercase letters, digits and dashes'),
    text: z.string().trim().min(5).max(200),
    timeLimitSec: z.number().int().min(5).max(120).default(25),
    /** Whole-prompt multiplier, e.g. 2 for a finale. */
    multiplier: z.number().min(0).max(5).default(1),
    /** Each group is answers that count as the same; the first entry is how it's displayed. */
    aliases: z.array(z.array(answerText).min(2)).default([]),
    overrides: z.array(Override).default([]),
  })
  .superRefine((p, ctx) => {
    const seen = new Map<string, number>();
    p.aliases.forEach((group, g) => {
      for (const a of group) {
        const key = loose(a);
        const prev = seen.get(key);
        if (prev !== undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['aliases', g],
            message: `"${a}" is already in alias group ${prev}`,
          });
        }
        seen.set(key, g);
      }
    });
    const overridden = new Set<string>();
    p.overrides.forEach((o, i) => {
      const key = loose(o.answer);
      if (overridden.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['overrides', i], message: `"${o.answer}" has two overrides` });
      }
      overridden.add(key);
    });
  });
export type Prompt = z.infer<typeof Prompt>;

export const Content = z
  .object({
    version: z.literal(1),
    prompts: z.array(Prompt).min(1).max(30),
    depth: z
      .object({
        /** Total points that reach the bottom of the world (the Ring of Fire). */
        pointsToBottom: z.number().int().min(100).max(100_000),
      })
      .default({ pointsToBottom: 2000 }),
  })
  .superRefine((c, ctx) => {
    const ids = new Set<string>();
    c.prompts.forEach((p, i) => {
      if (ids.has(p.id))
        ctx.addIssue({ code: 'custom', path: ['prompts', i, 'id'], message: `duplicate id "${p.id}"` });
      ids.add(p.id);
    });
  });
export type Content = z.infer<typeof Content>;
/** What you write in a content file: defaults may be left out. */
export type ContentInput = z.input<typeof Content>;

/** Identity function that gives a content file type-checking and autocomplete. */
export function defineContent(content: ContentInput): ContentInput {
  return content;
}

/** Validate content, returning readable error lines instead of throwing. */
export function validateContent(
  raw: unknown,
): { ok: true; content: Content } | { ok: false; errors: string[] } {
  const result = Content.safeParse(raw);
  if (result.success) return { ok: true, content: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

/** Hex SHA-256 of the canonical JSON form. Posted before the game as a commitment. */
export async function contentHash(content: Content): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(content));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
