import { useEffect, useState, type FormEvent } from 'react';
import { FINAL_GUESS_MS, MAX_ANSWER, type ClientMessage, type GameView } from '@fgrillion/shared';
import { Scoreboard, Timer } from './Scoreboard.tsx';
import { rankOf } from './rank.ts';
import { useServerNow } from './useRoom.ts';
import { DigWorld } from './dig/DigWorld.tsx';

interface Props {
  view: GameView;
  me: { id: string; name: string };
  send: (m: ClientMessage) => void;
  error: { message: string } | null;
  clockOffset: number;
}

/** A phone: answer prompts and see your own dig. */
export function PlayerScreen({ view, me, send, error, clockOffset }: Props) {
  const score = view.players.find((p) => p.id === me.id)?.score ?? 0;
  const rank = rankOf(view.players, score);
  const tied = view.players.filter((p) => p.score === score).length > 1;

  // At the end, show your own depth first, then pan down to the Ring of Fire.
  const [showCore, setShowCore] = useState(false);
  useEffect(() => {
    if (view.phase !== 'final') return;
    const t = setTimeout(() => setShowCore(true), 3500);
    return () => {
      clearTimeout(t);
      setShowCore(false);
    };
  }, [view.phase]);

  return (
    <>
      <DigWorld
        diggers={view.players}
        ringOfFireAt={view.ringOfFireAt}
        follow={showCore ? 'core' : me.id}
        me={me.id}
        zoom={1.5}
        spriteRatio={0.75}
        focus={0.8}
        headroom={0.8}
        names={view.players.length <= 8}
      />
      <main className="phone">
        <header className="phone-header glass">
          <strong>{me.name}</strong>
          <span>
            {score} deep · #{rank}
          </span>
        </header>

        {view.phase === 'lobby' && (
          <section className="center glass">
            <h2>You're in!</h2>
            <p className="dim">Watch the TV. The dig starts soon.</p>
          </section>
        )}

        {view.phase === 'question' && view.round && (
          <AnswerForm
            key={view.round.number}
            view={view}
            send={send}
            error={error}
            clockOffset={clockOffset}
          />
        )}

        {view.phase === 'results' && view.results && <MyResult view={view} meId={me.id} />}

        {view.phase === 'final' && (
          <section className="center glass">
            <h2>
              {rank === 1
                ? tied
                  ? 'Tied for deepest!'
                  : 'You dug deepest!'
                : `You finished #${rank}${tied ? ' (tied)' : ''}`}
            </h2>
            {view.ringOfFireAt !== null && score >= view.ringOfFireAt && (
              <p className="ok">You reached the Ring of Fire!</p>
            )}
            <p className="big">{score} deep</p>
            <Scoreboard view={view} highlight={me.id} />
          </section>
        )}

        {error && view.phase !== 'question' && <p className="error glass">{error.message}</p>}
      </main>
    </>
  );
}

function AnswerForm({
  view,
  send,
  error,
  clockOffset,
}: {
  view: GameView;
  send: (m: ClientMessage) => void;
  error: { message: string } | null;
  clockOffset: number;
}) {
  const round = view.round!;
  const { yourAnswer, yourStatus: status, yourRejected, yourDeadline } = view;
  const now = useServerNow(clockOffset);
  const [text, setText] = useState(yourAnswer ?? '');
  const lastGuess = status === 'last-guess' && yourDeadline !== null;
  // A buzz when an answer is refused, so it's noticed without reading.
  useEffect(() => {
    if (error) navigator.vibrate?.([60, 40, 60]);
  }, [error]);
  const closed = status === 'out' || (now > round.endsAt && !lastGuess);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send({ type: 'answer', text });
  };
  return (
    <section className="stack glass">
      <h2 className="prompt">{round.text}</h2>
      {lastGuess ? (
        <Timer endsAt={yourDeadline} now={now} limit={Math.round(FINAL_GUESS_MS / 1000)} />
      ) : (
        <Timer endsAt={round.endsAt} now={now} limit={round.timeLimitSec} />
      )}
      {round.mode === 'listed' && (
        <p className="dim small">Only real answers count. You'll be told if it isn't one.</p>
      )}
      {round.mode === 'review' && (
        <p className="dim small">Answers that aren't on the list go to the host to check.</p>
      )}
      {lastGuess && (
        <p className="pop warn">The host didn't count "{yourRejected}". You get one last guess!</p>
      )}
      <form onSubmit={submit} className="stack">
        <input
          autoFocus
          placeholder={lastGuess ? 'Your last guess' : 'Your answer'}
          value={text}
          maxLength={MAX_ANSWER}
          disabled={closed}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" disabled={closed || !text.trim() || text.trim() === yourAnswer}>
          {lastGuess ? 'Lock in last guess' : yourAnswer ? 'Change answer' : 'Lock it in'}
        </button>
      </form>
      {error && (
        <p className="pop bad" role="alert" key={error.message}>
          {error.message}
        </p>
      )}
      {status === 'accepted' && <p className="ok">Locked in: {yourAnswer}</p>}
      {status === 'pending' && (
        <p className="ok">
          Locked in: {yourAnswer}
          <br />
          <span className="dim small">It's not on the list, so the host will check it.</span>
        </p>
      )}
      {status === 'out' && (
        <p className="pop bad">The host didn't count "{yourRejected}". You're out of guesses this round.</p>
      )}
      {closed && status === 'none' && <p className="dim">Time's up.</p>}
    </section>
  );
}

function MyResult({ view, meId }: { view: GameView; meId: string }) {
  const results = view.results!;
  const me = view.players.find((p) => p.id === meId);
  const group = results.groups.find((g) => g.names.includes(me?.name ?? ''));
  const points = results.points[meId] ?? 0;
  return (
    <section className="center glass">
      <p className="dim">{results.text}</p>
      {group ? (
        <>
          <h2>{group.display}</h2>
          <p className="dim">
            {group.override === 'unlisted'
              ? "That one didn't count, so it scores nothing."
              : results.groups.length === 1 && group.count === 1
                ? 'Nobody else answered, so it scores nothing.'
                : group.count === 1
                  ? 'Only you said it!'
                  : `${group.count} people said it`}
          </p>
        </>
      ) : (
        <h2 className="dim">No answer</h2>
      )}
      <p className="big">+{points}</p>
      <p className="dim">Look at the TV for everyone's answers.</p>
    </section>
  );
}
