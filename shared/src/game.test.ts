import { describe, expect, it } from 'vitest';
import example from '../../content/example.ts';
import { Content } from './content.ts';
import {
  ANSWER_GRACE_MS,
  FINAL_GUESS_MS,
  advance,
  allAnswered,
  closeRound,
  join,
  kick,
  newGame,
  nextDeadline,
  readyToClose,
  reset,
  review,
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
    expect(allAnswered(s, ['id-Nick', 'id-Ras', 'id-Noah'], 2000)).toBe(false);
    s = must(submitAnswer(s, 'id-Noah', 'anchovies', 2000));
    expect(allAnswered(s, ['id-Nick', 'id-Ras', 'id-Noah'], 2000)).toBe(true);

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

describe('checked answers', () => {
  const checked = Content.parse({
    version: 1,
    prompts: [
      {
        id: 'channels',
        text: 'Name a voice channel.',
        onlyListed: true,
        aliases: [['Gaming'], ['League', 'lol']],
      },
      {
        id: 'games',
        text: 'Name a game we scrimmed.',
        onlyListed: true,
        review: true,
        aliases: [['Deadlock'], ['Valorant', 'val']],
      },
    ],
  });
  const loadChecked = () => ({ content: checked, contentSource: 'uploaded' as const });
  const ids = ['id-Nick', 'id-Ras', 'id-Noah'];
  const round1 = () => must(advance(withPlayers('Nick', 'Ras', 'Noah'), 0, loadChecked));
  const round2 = () => must(advance(must(closeRound(round1())), 0, loadChecked));

  it('refuses an off-list answer on a listed prompt, so the player can try again', () => {
    const s = round1();
    const r = submitAnswer(s, 'id-Nick', 'Minecraft', 1);
    expect(r).toEqual({ ok: false, error: '"Minecraft" isn\'t an answer. Try another.' });
    expect(must(submitAnswer(s, 'id-Nick', 'LOL', 2)).round?.answers).toEqual({ 'id-Nick': 'LOL' });
  });

  it('holds an off-list answer for the host on a review prompt', () => {
    const s = must(submitAnswer(round2(), 'id-Nick', 'Among Us', 1));
    expect(s.round?.pending).toEqual({ 'id-Nick': 'Among Us' });
    expect(s.round?.answers).toEqual({});
    const host = viewFor(s, { role: 'host' }, new Set(ids), 2);
    expect(host.review).toMatchObject({ open: false, waiting: 1, items: [] }); // still answering
    const later = viewFor(s, { role: 'host' }, new Set(ids), s.round!.endsAt);
    expect(later.review?.items).toEqual([
      { key: 'among us', text: 'Among Us', spellings: ['Among Us'], names: ['Nick'] },
    ]);
    expect(later.review?.groups.map((g) => g.display)).toEqual(['Deadlock', 'Valorant']);
    expect(viewFor(s, { role: 'player', playerId: 'id-Nick' }, new Set(ids), 2).yourStatus).toBe('pending');
  });

  it.each([
    ['accept', { kind: 'accept' } as const, [['Deadlock'], ['Valorant', 'val'], ['Among Us', 'among us!']]],
    [
      'merge into a listed answer',
      { kind: 'merge', group: 1 } as const,
      [['Deadlock'], ['Valorant', 'val', 'Among Us', 'among us!']],
    ],
  ])('%s: counts everyone who gave it, and adds it to the list', (_, decision, aliases) => {
    let s = round2();
    s = must(submitAnswer(s, 'id-Nick', 'Among Us', 1));
    s = must(submitAnswer(s, 'id-Ras', 'among us!', 1));
    s = must(review(s, 'among us', decision, 30_000));
    expect(s.round?.answers).toEqual({ 'id-Nick': 'Among Us', 'id-Ras': 'among us!' });
    expect(s.round?.pending).toEqual({});
    expect(s.content?.prompts[1]?.aliases).toEqual(aliases);
    // Someone else typing it now counts straight away.
    expect(must(submitAnswer(s, 'id-Noah', 'AMONG US', 2)).round?.answers['id-Noah']).toBe('AMONG US');
  });

  it('merges two waiting answers into one new answer', () => {
    let s = round2();
    s = must(submitAnswer(s, 'id-Nick', 'SCP', 1));
    s = must(submitAnswer(s, 'id-Ras', 'SCP Secret Laboratory', 1));
    s = must(review(s, 'scp secret laboratory', { kind: 'merge', into: 'scp' }, 30_000));
    expect(s.content?.prompts[1]?.aliases.at(-1)).toEqual(['SCP', 'SCP Secret Laboratory']);
    s = must(closeRound(s));
    expect(s.results?.groups.map((g) => [g.display, g.count])).toEqual([['SCP', 2]]);
  });

  it('gives a turned-down player one last guess, then they are out', () => {
    let s = round2();
    const end = s.round!.endsAt;
    s = must(submitAnswer(s, 'id-Nick', 'Chess', 1));
    s = must(review(s, 'chess', { kind: 'reject' }, end + 2000));
    const nick = viewFor(s, { role: 'player', playerId: 'id-Nick' }, new Set(ids), end + 2000);
    expect(nick).toMatchObject({
      yourStatus: 'last-guess',
      yourRejected: 'Chess',
      yourDeadline: end + 2000 + FINAL_GUESS_MS,
    });
    expect(readyToClose(s, ['id-Nick'], end + 3000)).toBe(false); // last guess open
    expect(nextDeadline(s, end + 3000)).toBe(end + 2000 + FINAL_GUESS_MS + ANSWER_GRACE_MS + 50);

    // The same turned-down answer is refused at once (no strike).
    expect(submitAnswer(s, 'id-Nick', 'chess', end + 3000).ok).toBe(false);
    s = must(submitAnswer(s, 'id-Nick', 'Checkers', end + 4000));
    expect(submitAnswer(s, 'id-Nick', 'Deadlock', end + 4500)).toEqual({ ok: false, error: "Time's up." }); // guess used
    s = must(review(s, 'checker', { kind: 'reject' }, end + 5000));
    expect(viewFor(s, { role: 'player', playerId: 'id-Nick' }, new Set(), end + 5000).yourStatus).toBe('out');
    expect(submitAnswer(s, 'id-Nick', 'Deadlock', end + 5000).ok).toBe(false);
    expect(readyToClose(s, ['id-Nick'], end + 5000)).toBe(true);
    s = must(closeRound(s));
    expect(s.results?.groups).toMatchObject([{ display: 'Checkers', override: 'unlisted', points: 0 }]);
  });

  it('a last guess on the list counts', () => {
    let s = round2();
    s = must(submitAnswer(s, 'id-Nick', 'Chess', 1));
    s = must(review(s, 'chess', { kind: 'reject' }, 2));
    s = must(submitAnswer(s, 'id-Nick', 'val', 3));
    expect(s.round?.answers).toEqual({ 'id-Nick': 'val' });
    expect(allAnswered(s, ['id-Nick'], 3)).toBe(true);
  });

  it('waits for the host: a pending answer blocks closing even after the timer', () => {
    let s = round2();
    s = must(submitAnswer(s, 'id-Nick', 'Chess', 1));
    const after = s.round!.endsAt + ANSWER_GRACE_MS + 100;
    expect(readyToClose(s, ids, after)).toBe(false);
    expect(nextDeadline(s, after)).toBeNull();
    // The host can still force it: waiting answers score 0.
    s = must(closeRound(s));
    expect(s.results?.groups).toMatchObject([{ display: 'Chess', override: 'unlisted' }]);
  });

  it('rejects bad review calls', () => {
    const s = must(submitAnswer(round2(), 'id-Nick', 'Chess', 1));
    expect(review(s, 'nope', { kind: 'accept' }, 2).ok).toBe(false);
    expect(review(s, 'chess', { kind: 'merge', group: 9 }, 2).ok).toBe(false);
    expect(review(s, 'chess', { kind: 'merge', into: 'chess' }, 2).ok).toBe(false);
    expect(review(s, 'chess', { kind: 'merge', into: 'other' }, 2).ok).toBe(false);
  });

  it('keeps accepted answers out of other screens until results', () => {
    let s = must(submitAnswer(round2(), 'id-Nick', 'Among Us', 1));
    s = must(review(s, 'among us', { kind: 'accept' }, 2));
    const ras = JSON.stringify(viewFor(s, { role: 'player', playerId: 'id-Ras' }, new Set(ids), 3));
    expect(ras).not.toContain('Among Us');
    expect(ras).not.toContain('Valorant');
  });
});
