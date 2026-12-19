import { describe, expect, it } from 'vitest';
import example from '../../content/example.ts';
import { Content } from './content.ts';
import {
  ANSWER_GRACE_MS,
  advance,
  allAnswered,
  closeRound,
  join,
  kick,
  newGame,
  reset,
  submitAnswer,
  viewFor,
  type GameState,
  type Result,
} from './game.ts';

const content = Content.parse(example);
const load = () => ({ content, contentSource: 'example' as const });

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

function withPlayers(...names: string[]): GameState {
  let s = newGame();
  names.forEach((name, i) => {
    s = must(join(s, { name }, { id: `id-${name}`, token: `tok-${name}`, now: i })).state;
  });
  return s;
}

describe('joining', () => {
  it('adds players and rejoins by token', () => {
    const s = withPlayers('Nick', 'Ras');
    expect(s.players.map((p) => p.name)).toEqual(['Nick', 'Ras']);
    const again = must(join(s, { token: 'tok-Nick' }, { id: 'x', token: 'y', now: 9 }));
    expect(again.player.id).toBe('id-Nick');
    expect(again.state.players).toHaveLength(2);
  });

  it.each([
    [{ name: '' }, '1-20'],
    [{ name: 'x'.repeat(21) }, '1-20'],
    [{ name: ' ADMIN ' }, 'host'],
    [{ name: 'nick' }, 'already playing'],
    [{ token: 'stale' }, 'unknown-token'],
  ])('rejects %j', (input, message) => {
    const r = join(withPlayers('Nick'), input, { id: 'x', token: 'y', now: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(message);
  });

  it('cleans up spacing in names', () => {
    const s = must(join(newGame(), { name: '  Big   Pete ' }, { id: 'p', token: 't', now: 0 })).state;
    expect(s.players[0]?.name).toBe('Big Pete');
  });
});

describe('a full game', () => {
  it('runs lobby -> rounds -> final with scores adding up', () => {
    let s = withPlayers('Nick', 'Ras', 'Noah');
    expect(advance(newGame(), 0, load).ok).toBe(false); // nobody joined

    s = must(advance(s, 1000, load));
    expect(s).toMatchObject({ phase: 'question', roundIndex: 0, contentSource: 'example' });
    expect(s.round?.endsAt).toBe(1000 + 25_000);
    // 3 players, 6 normal prompts + one x2: max = 8 * 100*log2(3) = 1268; 0.7 of that.
    expect(s.ringOfFireAt).toBe(Math.round(0.7 * 8 * 100 * Math.log2(3)));
    expect(advance(s, 1000, load).ok).toBe(false); // must close first

    s = must(submitAnswer(s, 'id-Nick', 'Pepperoni', 2000));
    s = must(submitAnswer(s, 'id-Ras', 'roni', 2000));
    expect(allAnswered(s, ['id-Nick', 'id-Ras', 'id-Noah'])).toBe(false);
    s = must(submitAnswer(s, 'id-Noah', 'anchovies', 2000));
    expect(allAnswered(s, ['id-Nick', 'id-Ras', 'id-Noah'])).toBe(true);

    s = must(closeRound(s));
    expect(s.phase).toBe('results');
    expect(s.results?.groups.map((g) => [g.display, g.count, g.points])).toEqual([
      ['Pepperoni', 2, 58],
      ['anchovies', 1, 158],
    ]);
    expect(s.players.map((p) => p.score)).toEqual([58, 58, 158]);

    for (let i = 1; i < content.prompts.length; i++) {
      s = must(advance(s, 0, load));
      expect(s.roundIndex).toBe(i);
      s = must(closeRound(s)); // nobody answers: 0 points
    }
    s = must(advance(s, 0, load));
    expect(s.phase).toBe('final');
    expect(s.players.map((p) => p.score)).toEqual([58, 58, 158]);

    s = reset(s);
    expect(s).toMatchObject({ phase: 'lobby', roundIndex: -1, content: null });
    expect(s.players.map((p) => p.score)).toEqual([0, 0, 0]);
  });

  it('lets players change or clear an answer, until the grace period ends', () => {
    let s = must(advance(withPlayers('Nick'), 0, load));
    s = must(submitAnswer(s, 'id-Nick', 'ham', 1));
    s = must(submitAnswer(s, 'id-Nick', 'olives', 2));
    expect(s.round?.answers).toEqual({ 'id-Nick': 'olives' });
    s = must(submitAnswer(s, 'id-Nick', '   ', 3));
    expect(s.round?.answers).toEqual({});
    const end = s.round!.endsAt;
    expect(submitAnswer(s, 'id-Nick', 'ham', end + ANSWER_GRACE_MS).ok).toBe(true);
    expect(submitAnswer(s, 'id-Nick', 'ham', end + ANSWER_GRACE_MS + 1).ok).toBe(false);
    expect(submitAnswer(s, 'id-stranger', 'ham', 1).ok).toBe(false);
  });

  it('keeps the content snapshot even if new content would load mid-game', () => {
    let s = must(advance(withPlayers('Nick'), 0, load));
    s = must(closeRound(s));
    const other = () => ({
      content: Content.parse({ version: 1, prompts: [{ id: 'x', text: 'Other prompt' }] }),
      contentSource: 'uploaded' as const,
    });
    s = must(advance(s, 0, other));
    expect(s.contentSource).toBe('example');
    expect(s.roundIndex).toBe(1);
  });

  it('kicks a player and drops their answer', () => {
    let s = must(advance(withPlayers('Nick', 'Ras'), 0, load));
    s = must(submitAnswer(s, 'id-Ras', 'ham', 1));
    s = kick(s, 'id-Ras');
    expect(s.players.map((p) => p.name)).toEqual(['Nick']);
    expect(s.round?.answers).toEqual({});
  });
});

describe('viewFor', () => {
  it('hides answers, other prompts and tokens', () => {
    let s = must(advance(withPlayers('Nick', 'Ras'), 0, load));
    s = must(submitAnswer(s, 'id-Ras', 'secret answer', 1));
    const connected = new Set(['id-Nick']);
    const tv = viewFor(s, { role: 'host' }, connected, 5);
    const nick = viewFor(s, { role: 'player', playerId: 'id-Nick' }, connected, 5);
    const ras = viewFor(s, { role: 'player', playerId: 'id-Ras' }, connected, 5);

    for (const v of [tv, nick]) {
      const text = JSON.stringify(v);
      expect(text).not.toContain('secret answer');
      expect(text).not.toContain('board game'); // the next prompt
      expect(text).not.toContain('tok-Ras');
    }
    expect(ras.yourAnswer).toBe('secret answer');
    expect(nick.you).toEqual({ role: 'player', id: 'id-Nick', name: 'Nick', token: 'tok-Nick' });
    expect(tv.round).toMatchObject({ number: 1, total: 7, text: 'Name a pizza topping.' });
    expect(tv.players.map((p) => [p.name, p.connected, p.answered])).toEqual([
      ['Nick', true, false],
      ['Ras', false, true],
    ]);
  });

  it('shows a kicked player as a guest', () => {
    const s = kick(withPlayers('Nick'), 'id-Nick');
    expect(viewFor(s, { role: 'player', playerId: 'id-Nick' }, new Set(), 0).you).toEqual({ role: 'guest' });
  });
});
