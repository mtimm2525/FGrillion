import { ringOfFireAt, type Content, type Prompt } from './content.ts';
import { listedKeys, normalize, scoreRound } from './scoring.ts';

/**
 * The game as a pure state machine. The GameRoom Durable Object stores a
 * GameState, feeds it events, and sends each screen `viewFor(...)`.
 *
 *   lobby --advance--> question --close/timer/all answered--> results --advance--> question ... --> final
 *   any --reset--> lobby (players kept, scores cleared)
 *
 * Answer checking depends on the prompt (see `modeOf`):
 *   open:   anything counts.
 *   listed: an off-list answer is refused on the spot; the player tries again.
 *   review: an off-list answer waits for the host, who accepts it (as a new answer, or
 *           merged into a listed one or another waiting one) or turns it down. A player
 *           turned down once gets one last guess (FINAL_GUESS_MS, even past the timer);
 *           turned down twice, they're out for the round. The round can't close by
 *           itself while answers wait or a last guess is open.
 */

export type Phase = 'lobby' | 'question' | 'results' | 'final';

export const MAX_PLAYERS = 20;
export const MAX_NAME = 20;
export const MAX_ANSWER = 80;
/** Answers this late after the timer still count (network lag). */
export const ANSWER_GRACE_MS = 1500;
/** How long a player turned down by the host has for their last guess (at least). */
export const FINAL_GUESS_MS = 20_000;
/** Typing this name on the join screen asks for the PIN and makes this screen the TV. */
export const ADMIN_NAME = 'admin';

export interface Player {
  id: string;
  token: string;
  name: string;
  score: number;
  joinedAt: number;
}

export interface RoundResults {
  number: number;
  text: string;
  groups: { display: string; count: number; points: number; playerIds: string[]; override: string | null }[];
  points: Record<string, number>;
}

export interface GameState {
  phase: Phase;
  players: Player[];
  /** Content snapshot taken when the game starts, so an upload mid-game can't shift rounds. */
  content: Content | null;
  contentSource: 'uploaded' | 'example' | null;
  /** Points where the Ring of Fire starts, fixed when the game starts (depends on player count). */
  ringOfFireAt: number | null;
  /** Index into content.prompts of the current or last round; -1 before the first. */
  roundIndex: number;
  round: Round | null;
  results: RoundResults | null;
}

export interface Round {
  startedAt: number;
  endsAt: number;
  /** Answers that count: on the list, accepted by the host, or anything on an open prompt. */
  answers: Record<string, string>;
  /** Off-list answers waiting for the host (review prompts). */
  pending: Record<string, string>;
  /** A player's latest turned-down answer; shown as off-list if nothing replaces it. */
  rejected: Record<string, string>;
  /** Times the host turned a player down this round; at 2 they're out of guesses. */
  strikes: Record<string, number>;
  /** Deadline for a player's last guess after their first turn-down; removed once used. */
  lastGuessUntil: Record<string, number>;
  /** Normalized answers the host turned down; submitting one again is refused at once. */
  rejectedKeys: string[];
}

export type AnswerMode = 'open' | 'listed' | 'review';
export const modeOf = (p: Pick<Prompt, 'onlyListed' | 'review'>): AnswerMode =>
  !p.onlyListed ? 'open' : p.review ? 'review' : 'listed';

const emptyRound = (startedAt: number, endsAt: number): Round => ({
  startedAt,
  endsAt,
  answers: {},
  pending: {},
  rejected: {},
  strikes: {},
  lastGuessUntil: {},
  rejectedKeys: [],
});

const copyRound = (r: Round): Round => ({
  ...r,
  answers: { ...r.answers },
  pending: { ...r.pending },
  rejected: { ...r.rejected },
  strikes: { ...r.strikes },
  lastGuessUntil: { ...r.lastGuessUntil },
  rejectedKeys: [...r.rejectedKeys],
});

const currentPrompt = (state: GameState): Prompt | undefined =>
  state.round ? state.content?.prompts[state.roundIndex] : undefined;

const lastGuessOpen = (r: Round, id: string, now: number) => {
  const until = r.lastGuessUntil[id];
  return until !== undefined && now <= until + ANSWER_GRACE_MS;
};

/** Nothing more can change for this player this round. */
const settled = (r: Round, id: string, now: number) =>
  id in r.answers || (id in r.rejected && !(id in r.pending) && !lastGuessOpen(r, id, now));

/** The player has put in something (counted, waiting, or turned down). */
const submitted = (r: Round, id: string) => id in r.answers || id in r.pending || id in r.rejected;

export const newGame = (): GameState => ({
  phase: 'lobby',
  players: [],
  content: null,
  contentSource: null,
  ringOfFireAt: null,
  roundIndex: -1,
  round: null,
  results: null,
});

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Join with a name, or rejoin with a token from a previous join. */
export function join(
  state: GameState,
  input: { name?: string | undefined; token?: string | undefined },
  ids: { id: string; token: string; now: number },
): Result<{ state: GameState; player: Player }> {
  const existing = input.token ? state.players.find((p) => p.token === input.token) : undefined;
  if (existing) return ok({ state, player: existing });
  if (input.name === undefined) return fail('unknown-token');

  const name = input.name.trim().replace(/\s+/g, ' ');
  if (name.length < 1 || name.length > MAX_NAME) return fail(`Names are 1-${MAX_NAME} characters.`);
  if (sameName(name, ADMIN_NAME)) return fail('That name is for the host.');
  if (state.players.some((p) => sameName(p.name, name))) return fail(`${name} is already playing.`);
  if (state.players.length >= MAX_PLAYERS) return fail('The game is full.');

  const player: Player = { id: ids.id, token: ids.token, name, score: 0, joinedAt: ids.now };
  return ok({ state: { ...state, players: [...state.players, player] }, player });
}

export function kick(state: GameState, playerId: string): GameState {
  let round = state.round;
  if (round) {
    round = copyRound(round);
    delete round.answers[playerId];
    delete round.pending[playerId];
    delete round.rejected[playerId];
    delete round.strikes[playerId];
    delete round.lastGuessUntil[playerId];
  }
  return { ...state, players: state.players.filter((p) => p.id !== playerId), round };
}

/** Host's main button: start the game, or go to the next round, or to the final screen. */
export function advance(
  state: GameState,
  now: number,
  loadContent: () => Pick<GameState, 'content' | 'contentSource'>,
): Result<GameState> {
  if (state.phase === 'question') return fail('Close the round first.');
  if (state.phase === 'final') return fail('The game is over. Start a new game.');
  if (state.players.length === 0) return fail('Wait for at least one player.');

  const base = state.phase === 'lobby' ? { ...state, ...loadContent() } : state;
  const content = base.content;
  if (!content) return fail('No content loaded.');
  if (state.phase === 'lobby') base.ringOfFireAt = ringOfFireAt(content, state.players.length);
  const index = base.roundIndex + 1;
  const prompt = content.prompts[index];
  if (!prompt) return ok({ ...base, phase: 'final', round: null });
  return ok({
    ...base,
    phase: 'question',
    roundIndex: index,
    round: emptyRound(now, now + prompt.timeLimitSec * 1000),
    results: null,
  });
}

export function submitAnswer(
  state: GameState,
  playerId: string,
  text: string,
  now: number,
): Result<GameState> {
  const prompt = currentPrompt(state);
  if (state.phase !== 'question' || !state.round || !prompt) return fail('No round is open.');
  if (!state.players.some((p) => p.id === playerId)) return fail('You are not in this game.');
  const r = state.round;
  if ((r.strikes[playerId] ?? 0) >= 2) return fail("You're out of guesses this round.");
  if (now > r.endsAt + ANSWER_GRACE_MS && !lastGuessOpen(r, playerId, now)) return fail("Time's up.");

  const clean = text.trim().replace(/\s+/g, ' ').slice(0, MAX_ANSWER);
  const key = normalize(clean);
  const next = copyRound(r);
  if (!key) {
    delete next.answers[playerId];
    delete next.pending[playerId];
    return ok({ ...state, round: next });
  }

  const mode = modeOf(prompt);
  const listed = mode === 'open' || listedKeys(prompt.aliases).has(key);
  if (!listed && mode === 'listed') return fail(`"${clean}" isn't an answer. Try another.`);
  if (!listed && next.rejectedKeys.includes(key))
    return fail(`The host already turned down "${clean}". Try another.`);

  if (listed) {
    next.answers[playerId] = clean;
    delete next.pending[playerId];
  } else {
    next.pending[playerId] = clean;
    delete next.answers[playerId];
  }
  delete next.rejected[playerId];
  // A player who was turned down once has now used their last guess.
  if (next.strikes[playerId]) delete next.lastGuessUntil[playerId];
  return ok({ ...state, round: next });
}

export type ReviewDecision =
  | { kind: 'accept' }
  | { kind: 'reject' }
  | { kind: 'merge'; group: number }
  | { kind: 'merge'; into: string };

/**
 * The host's call on a waiting answer (every player who gave it, by normalized `key`).
 * Accepting adds it to this prompt's list for the rest of the game, so anyone else who
 * gives it (now or later this round) counts at once.
 */
export function review(
  state: GameState,
  key: string,
  decision: ReviewDecision,
  now: number,
): Result<GameState> {
  const prompt = currentPrompt(state);
  if (state.phase !== 'question' || !state.round || !state.content || !prompt)
    return fail('No round is open.');
  const next = copyRound(state.round);
  const waiting = (k: string) => Object.entries(next.pending).filter(([, t]) => normalize(t) === k);
  const these = waiting(key);
  if (these.length === 0) return fail('That answer is no longer waiting.');
  const spellings = (list: [string, string][]) => [...new Set(list.map(([, t]) => t))];

  if (decision.kind === 'reject') {
    for (const [id, text] of these) {
      const strikes = (next.strikes[id] ?? 0) + 1;
      next.strikes[id] = strikes;
      next.rejected[id] = text;
      delete next.pending[id];
      if (strikes === 1) next.lastGuessUntil[id] = Math.max(next.endsAt, now + FINAL_GUESS_MS);
      else delete next.lastGuessUntil[id];
    }
    if (!next.rejectedKeys.includes(key)) next.rejectedKeys.push(key);
    return ok({ ...state, round: next });
  }

  const aliases = prompt.aliases.map((g) => [...g]);
  if (decision.kind === 'accept') {
    aliases.push(spellings(these));
  } else if ('group' in decision) {
    const group = aliases[decision.group];
    if (!group) return fail('No such answer to merge into.');
    group.push(...spellings(these));
  } else {
    if (decision.into === key) return fail("Can't merge an answer into itself.");
    const other = waiting(decision.into);
    if (other.length === 0) return fail('That other answer is no longer waiting.');
    aliases.push([...spellings(other), ...spellings(these)]);
  }

  // Anyone now on the list counts.
  const listed = listedKeys(aliases);
  for (const [id, text] of Object.entries(next.pending)) {
    if (listed.has(normalize(text))) {
      next.answers[id] = text;
      delete next.pending[id];
    }
  }
  const prompts = state.content.prompts.map((p, i) => (i === state.roundIndex ? { ...p, aliases } : p));
  return ok({ ...state, content: { ...state.content, prompts }, round: next });
}

/** True when nothing more can change for any of these (connected) players. */
export function allAnswered(state: GameState, playerIds: Iterable<string>, now: number): boolean {
  const r = state.round;
  if (state.phase !== 'question' || !r) return false;
  const ids = [...playerIds];
  return ids.length > 0 && ids.every((id) => settled(r, id, now));
}

/**
 * The round closes by itself when the timer is out (or every connected player is
 * settled), no answer is waiting for the host, and no last guess is open.
 */
export function readyToClose(state: GameState, connected: Iterable<string>, now: number): boolean {
  const r = state.round;
  if (state.phase !== 'question' || !r) return false;
  if (Object.keys(r.pending).length > 0) return false;
  if (Object.keys(r.lastGuessUntil).some((id) => lastGuessOpen(r, id, now))) return false;
  return now > r.endsAt + ANSWER_GRACE_MS || allAnswered(state, connected, now);
}

/** When the room should next check `readyToClose` (timer end or a last-guess deadline). */
export function nextDeadline(state: GameState, now: number): number | null {
  const r = state.round;
  if (state.phase !== 'question' || !r) return null;
  const times = [r.endsAt, ...Object.values(r.lastGuessUntil)]
    .map((t) => t + ANSWER_GRACE_MS + 50)
    .filter((t) => t > now);
  return times.length ? Math.min(...times) : null;
}

/** End the open round: score it, add points, show results. */
export function closeRound(state: GameState): Result<GameState> {
  if (state.phase !== 'question' || !state.round || !state.content) return fail('No round is open.');
  const prompt = state.content.prompts[state.roundIndex];
  if (!prompt) return fail('No round is open.');
  // Waiting or turned-down answers show in the results as off-list (0 points, not counted).
  const r = state.round;
  const all = { ...r.rejected, ...r.pending, ...r.answers };
  const answers = Object.entries(all).map(([playerId, text]) => ({ playerId, text }));
  const score = scoreRound(
    prompt,
    answers,
    state.players.map((p) => p.id),
  );
  const results: RoundResults = {
    number: state.roundIndex + 1,
    text: prompt.text,
    groups: score.groups.map((g) => ({
      display: g.display,
      count: g.playerIds.length,
      points: g.points,
      playerIds: g.playerIds,
      override: g.override,
    })),
    points: score.points,
  };
  return ok({
    ...state,
    phase: 'results',
    round: null,
    results,
    players: state.players.map((p) => ({ ...p, score: p.score + (score.points[p.id] ?? 0) })),
  });
}

export function reset(state: GameState): GameState {
  return { ...newGame(), players: state.players.map((p) => ({ ...p, score: 0 })) };
}

export interface HostReview {
  /** Answering is over (timer out, or every connected player answered): show the answers. */
  open: boolean;
  waiting: number;
  items: { key: string; text: string; spellings: string[]; names: string[] }[];
  /** The prompt's current list, to merge into. */
  groups: { index: number; display: string }[];
  /** Players turned down once who still have a last guess. */
  lastGuesses: { name: string; until: number }[];
}

/** Who is looking at a view. */
export type Viewer = { role: 'host' } | { role: 'player'; playerId: string } | { role: 'guest' };

export interface GameView {
  phase: Phase;
  serverNow: number;
  you: { role: 'host' } | { role: 'player'; id: string; name: string; token: string } | { role: 'guest' };
  players: { id: string; name: string; score: number; connected: boolean; answered: boolean }[];
  round: {
    number: number;
    total: number;
    text: string;
    endsAt: number;
    timeLimitSec: number;
    multiplier: number;
    mode: AnswerMode;
  } | null;
  /** Your counted or waiting answer this round. */
  yourAnswer: string | null;
  /**
   * accepted: counts. pending: waiting for the host. last-guess: turned down, one more try
   * until `yourDeadline`. out: turned down twice (or the last guess ran out).
   */
  yourStatus: 'none' | 'accepted' | 'pending' | 'last-guess' | 'out';
  yourRejected: string | null;
  yourDeadline: number | null;
  /** Host only, during a review round. Answer text appears only once answering is over. */
  review: HostReview | null;
  results:
    | (Omit<RoundResults, 'groups'> & {
        groups: {
          display: string;
          count: number;
          points: number;
          names: string[];
          override: string | null;
        }[];
      })
    | null;
  totalRounds: number | null;
  /** Points where the Ring of Fire (layer 8) starts; null in the lobby. */
  ringOfFireAt: number | null;
  contentSource: GameState['contentSource'];
}

/**
 * What one screen may see. Answers stay hidden until the round closes; only the
 * current prompt is ever sent; a player's token goes only to that player.
 */
export function viewFor(
  state: GameState,
  viewer: Viewer,
  connected: ReadonlySet<string>,
  now: number,
): GameView {
  const me = viewer.role === 'player' ? state.players.find((p) => p.id === viewer.playerId) : undefined;
  const nameOf = new Map(state.players.map((p) => [p.id, p.name]));
  const prompt = currentPrompt(state);
  const r = state.round;
  const mine = me && r ? statusOf(r, me.id, now) : null;
  return {
    phase: state.phase,
    serverNow: now,
    you:
      viewer.role === 'host'
        ? { role: 'host' }
        : me
          ? { role: 'player', id: me.id, name: me.name, token: me.token }
          : { role: 'guest' },
    players: [...state.players]
      .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        connected: connected.has(p.id),
        answered: !!r && submitted(r, p.id),
      })),
    round:
      state.round && prompt
        ? {
            number: state.roundIndex + 1,
            total: state.content?.prompts.length ?? 0,
            text: prompt.text,
            endsAt: state.round.endsAt,
            timeLimitSec: prompt.timeLimitSec,
            multiplier: prompt.multiplier,
            mode: modeOf(prompt),
          }
        : null,
    yourAnswer: (me && r && (r.answers[me.id] ?? r.pending[me.id])) ?? null,
    yourStatus: mine ?? 'none',
    yourRejected: (me && r?.rejected[me.id]) ?? null,
    yourDeadline: me && r && mine === 'last-guess' ? (r.lastGuessUntil[me.id] ?? null) : null,
    review:
      viewer.role === 'host' && r && prompt && modeOf(prompt) === 'review'
        ? hostReview(state, r, prompt, connected, nameOf, now)
        : null,
    results: state.results && {
      ...state.results,
      groups: state.results.groups.map(({ playerIds, ...g }) => ({
        ...g,
        names: playerIds.map((id) => nameOf.get(id) ?? '?'),
      })),
    },
    totalRounds: state.content?.prompts.length ?? null,
    ringOfFireAt: state.ringOfFireAt,
    contentSource: state.contentSource,
  };
}

function statusOf(r: Round, id: string, now: number): GameView['yourStatus'] {
  if (id in r.answers) return 'accepted';
  if (id in r.pending) return 'pending';
  if (lastGuessOpen(r, id, now)) return 'last-guess';
  if (id in r.rejected) return 'out';
  return 'none';
}

function hostReview(
  state: GameState,
  r: Round,
  prompt: Prompt,
  connected: ReadonlySet<string>,
  nameOf: Map<string, string>,
  now: number,
): HostReview {
  const here = state.players.filter((p) => connected.has(p.id));
  const open = now >= r.endsAt || (here.length > 0 && here.every((p) => submitted(r, p.id)));
  const byKey = new Map<string, { key: string; text: string; spellings: string[]; names: string[] }>();
  for (const [id, text] of Object.entries(r.pending)) {
    const key = normalize(text);
    const item = byKey.get(key) ?? { key, text, spellings: [], names: [] };
    if (!item.spellings.includes(text)) item.spellings.push(text);
    item.names.push(nameOf.get(id) ?? '?');
    byKey.set(key, item);
  }
  return {
    open,
    waiting: Object.keys(r.pending).length,
    items: open ? [...byKey.values()] : [],
    groups: open
      ? prompt.aliases
          .map((g, index) => ({ index, display: g[0] ?? '' }))
          .sort((a, b) => a.display.localeCompare(b.display))
      : [],
    lastGuesses: Object.entries(r.lastGuessUntil)
      .filter(([id]) => lastGuessOpen(r, id, now))
      .map(([id, until]) => ({ name: nameOf.get(id) ?? '?', until })),
  };
}
