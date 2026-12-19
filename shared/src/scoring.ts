import type { Override, Prompt } from './content.ts';

/**
 * Points for one answer: the surprisal of the answer among everyone who
 * answered the prompt, scaled to whole points.
 *
 *   points = round(100 * log2(total / count))
 *
 * (scoreRound gives a unique answer `uniquePoints(players)` instead.)
 *
 * A unique answer among 12 players is worth about 358; an answer everyone
 * gave is worth 0. Surprisal adds up across prompts, which is what makes the
 * running total work as a "depth".
 */
export function rarityPoints(total: number, count: number): number {
  if (!Number.isInteger(total) || !Number.isInteger(count)) {
    throw new RangeError('total and count must be integers');
  }
  if (total < 1 || count < 1 || count > total) {
    throw new RangeError(`need 1 <= count <= total, got count=${count}, total=${total}`);
  }
  return Math.round(100 * Math.log2(total / count));
}

/**
 * What a unique answer is worth with this many players: 100·log2(players), at least 100
 * (so a solo test still scores). It's the most one answer can earn, and the unit the Ring
 * of Fire depth is measured in.
 */
export function uniquePoints(players: number): number {
  return Math.round(100 * Math.log2(Math.max(2, players)));
}

/**
 * Canonical form of an answer, used to decide which answers count as the same:
 * accents and case dropped, punctuation and apostrophes removed, a leading
 * "the/a/an" dropped, and a simple plural "s" removed from the last word.
 * Returns "" for answers with nothing left (treated as blank).
 */
export function normalize(raw: string): string {
  let s = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  s = s.replace(/^(the|a|an) (?=.)/, '');
  const words = s.split(' ');
  const last = words.at(-1);
  if (last && last.length > 3 && last.endsWith('s') && !last.endsWith('ss')) {
    words[words.length - 1] = last.slice(0, -1);
  }
  return words.join(' ');
}

/** Normalized forms of every listed spelling, for checking an answer against the list. */
export function listedKeys(aliases: readonly (readonly string[])[]): Set<string> {
  return new Set(aliases.flat().map(normalize));
}

export interface RoundAnswer {
  playerId: string;
  text: string;
}

export interface AnswerGroup {
  /** How the answer is shown: the alias group's first entry, or the first spelling submitted. */
  display: string;
  playerIds: string[];
  /** Rarity points before overrides and the prompt multiplier. */
  basePoints: number;
  /** Points each player in the group earns. */
  points: number;
  /** An override's kind, or 'unlisted' for an answer not on an `onlyListed` prompt's list. */
  override: Override['kind'] | 'unlisted' | null;
}

export interface RoundScore {
  /** Most common first. */
  groups: AnswerGroup[];
  /** Points per player id; everyone in `playerIds` is present (0 if blank). */
  points: Record<string, number>;
}

type ScoringPrompt = Pick<Prompt, 'aliases' | 'overrides' | 'multiplier'> & { onlyListed?: boolean };

/**
 * Score one round. A unique answer gets `uniquePoints(players)`; a shared one gets
 * `rarityPoints(answers counted, how many gave it)`, so the most common scores least. Blank answers (or only punctuation) and, on `onlyListed` prompts,
 * answers not on the list get 0 and don't count toward N, so they can't make anyone
 * else's answer rarer.
 */
export function scoreRound(prompt: ScoringPrompt, answers: RoundAnswer[], playerIds: string[]): RoundScore {
  const aliasOf = new Map<string, string>();
  const aliasDisplay = new Map<string, string>();
  prompt.aliases.forEach((group, i) => {
    const key = `alias:${i}`;
    aliasDisplay.set(key, group[0] ?? '');
    for (const a of group) aliasOf.set(normalize(a), key);
  });
  const keyOf = (text: string) => {
    const n = normalize(text);
    if (n === '') return null;
    return aliasOf.get(n) ?? (prompt.onlyListed ? `unlisted:${n}` : `answer:${n}`);
  };

  const overrides = new Map<string, Override>();
  for (const o of prompt.overrides) {
    const key = keyOf(o.answer);
    if (key) overrides.set(key, o);
  }

  const groups = new Map<string, { display: string; playerIds: string[] }>();
  for (const { playerId, text } of answers) {
    const key = keyOf(text);
    if (!key) continue;
    const g = groups.get(key) ?? { display: aliasDisplay.get(key) ?? text.trim(), playerIds: [] };
    g.playerIds.push(playerId);
    groups.set(key, g);
  }

  const isUnlisted = (key: string) => key.startsWith('unlisted:');
  const total = [...groups.entries()].reduce((n, [k, g]) => (isUnlisted(k) ? n : n + g.playerIds.length), 0);
  const points: Record<string, number> = Object.fromEntries(playerIds.map((id) => [id, 0]));
  const uniqueMax = uniquePoints(playerIds.length);
  const scored: AnswerGroup[] = [...groups.entries()].map(([key, g]) => {
    if (isUnlisted(key)) {
      return {
        display: g.display,
        playerIds: g.playerIds,
        basePoints: 0,
        points: 0,
        override: 'unlisted' as const,
      };
    }
    // A unique answer is always worth the most anyone could get this round, even if few
    // (or no) others answered; otherwise rarity among everyone who gave a counted answer.
    const basePoints =
      g.playerIds.length === 1
        ? Math.max(uniqueMax, rarityPoints(total, 1))
        : rarityPoints(total, g.playerIds.length);
    const o = overrides.get(key);
    let p = basePoints;
    if (o?.kind === 'fixed') p = o.points;
    else if (o?.kind === 'bonus') p = basePoints + o.points;
    else if (o?.kind === 'multiplier') p = basePoints * o.factor;
    else if (o?.kind === 'invalid') p = 0;
    p = Math.max(0, Math.round(p * prompt.multiplier));
    for (const id of g.playerIds) points[id] = p;
    return { display: g.display, playerIds: g.playerIds, basePoints, points: p, override: o?.kind ?? null };
  });
  // Most common first; answers that weren't on the list go last.
  scored.sort(
    (a, b) =>
      Number(a.override === 'unlisted') - Number(b.override === 'unlisted') ||
      b.playerIds.length - a.playerIds.length ||
      a.display.localeCompare(b.display),
  );
  return { groups: scored, points };
}
