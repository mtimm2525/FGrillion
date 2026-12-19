import { z } from 'zod';
import { normalize } from './scoring.ts';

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
    /**
     * Each group is spellings that count as the same answer; the first entry is how it's
     * displayed. With `onlyListed`, these groups are the complete list of valid answers
     * (a group can then be a single spelling).
     */
    aliases: z.array(z.array(answerText).min(1)).default([]),
    /** Only answers in `aliases` score; anything else counts as invalid (0 points, not counted). */
    onlyListed: z.boolean().default(false),
    /**
     * With `onlyListed`: an off-list answer goes to the host to accept (as a new answer or
     * merged into one) or turn down, instead of being refused on the spot. A player the
     * host turns down gets one last guess.
     */
    review: z.boolean().default(false),
    overrides: z.array(Override).default([]),
  })
  .superRefine((p, ctx) => {
    if (p.onlyListed && p.aliases.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['aliases'],
        message: 'onlyListed needs at least one listed answer',
      });
    }
    if (p.review && !p.onlyListed) {
      ctx.addIssue({ code: 'custom', path: ['review'], message: 'review needs onlyListed' });
    }
    // Spellings are matched after normalize(), so two groups that normalize the same
    // would silently swallow each other.
    const seen = new Map<string, number>();
    p.aliases.forEach((group, g) => {
      for (const a of group) {
        const key = normalize(a);
        const prev = seen.get(key);
        if (prev !== undefined && prev !== g) {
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
        /**
         * Where the Ring of Fire (layer 8) starts, as a fraction of the most points anyone
         * could score. The game turns it into points when it starts, using the player
         * count, so 9 or 15 players dig about equally far. ~0.7 lets the top few reach it.
         */
        ringOfFire: z.number().min(0.1).max(1).default(0.7),
      })
      .default({ ringOfFire: 0.7 }),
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

/**
 * Points needed to reach the Ring of Fire: `depth.ringOfFire` times the maximum possible
 * total (a unique answer on every prompt, multipliers included).
 */
export function ringOfFireAt(content: Content, players: number): number {
  const perUnique = 100 * Math.log2(Math.max(2, players));
  const max = content.prompts.reduce((sum, p) => sum + perUnique * p.multiplier, 0);
  return Math.max(1, Math.round(content.depth.ringOfFire * max));
}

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
