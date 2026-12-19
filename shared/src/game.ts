import { ringOfFireAt, type Content } from './content.ts';
import { scoreRound } from './scoring.ts';

/**
 * The game as a pure state machine. The GameRoom Durable Object stores a
 * GameState, feeds it events, and sends each screen `viewFor(...)`.
 *
 *   lobby --advance--> question --close/timer/all answered--> results --advance--> question ... --> final
 *   any --reset--> lobby (players kept, scores cleared)
 */

export type Phase = 'lobby' | 'question' | 'results' | 'final';

export const MAX_PLAYERS = 20;
export const MAX_NAME = 20;
export const MAX_ANSWER = 80;
/** Answers this late after the timer still count (network lag). */
export const ANSWER_GRACE_MS = 1500;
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
  round: { startedAt: number; endsAt: number; answers: Record<string, string> } | null;
  results: RoundResults | null;
}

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
  const answers = { ...state.round?.answers };
  delete answers[playerId];
  return {
    ...state,
    players: state.players.filter((p) => p.id !== playerId),
    round: state.round && { ...state.round, answers },
  };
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
    round: { startedAt: now, endsAt: now + prompt.timeLimitSec * 1000, answers: {} },
    results: null,
  });
}

export function submitAnswer(
  state: GameState,
  playerId: string,
  text: string,
  now: number,
): Result<GameState> {
  if (state.phase !== 'question' || !state.round) return fail('No round is open.');
  if (now > state.round.endsAt + ANSWER_GRACE_MS) return fail("Time's up.");
  if (!state.players.some((p) => p.id === playerId)) return fail('You are not in this game.');
  const clean = text.trim().slice(0, MAX_ANSWER);
  const answers = { ...state.round.answers };
  if (clean) answers[playerId] = clean;
  else delete answers[playerId];
  return ok({ ...state, round: { ...state.round, answers } });
}

/** True when every listed (connected) player has answered. */
export function allAnswered(state: GameState, playerIds: Iterable<string>): boolean {
  if (state.phase !== 'question' || !state.round) return false;
  const ids = [...playerIds];
  return ids.length > 0 && ids.every((id) => id in state.round!.answers);
}

/** End the open round: score it, add points, show results. */
export function closeRound(state: GameState): Result<GameState> {
  if (state.phase !== 'question' || !state.round || !state.content) return fail('No round is open.');
  const prompt = state.content.prompts[state.roundIndex];
  if (!prompt) return fail('No round is open.');
  const answers = Object.entries(state.round.answers).map(([playerId, text]) => ({ playerId, text }));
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
  } | null;
  yourAnswer: string | null;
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
  const prompt = state.round && state.content?.prompts[state.roundIndex];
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
        answered: !!state.round && p.id in state.round.answers,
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
          }
        : null,
    yourAnswer: (me && state.round?.answers[me.id]) ?? null,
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
