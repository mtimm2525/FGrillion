import { useState, type FormEvent } from 'react';
import { MAX_ANSWER, type ClientMessage, type GameView } from '@fgrillion/shared';
import { Scoreboard, Timer } from './Scoreboard.tsx';
import { useServerNow } from './useRoom.ts';

interface Props {
  view: GameView;
  me: { id: string; name: string };
  send: (m: ClientMessage) => void;
  error: { message: string } | null;
  clockOffset: number;
}

/** A phone: answer prompts and see your own dig. */
export function PlayerScreen({ view, me, send, error, clockOffset }: Props) {
  const rank = view.players.findIndex((p) => p.id === me.id) + 1;
  const score = view.players.find((p) => p.id === me.id)?.score ?? 0;

  return (
    <main className="phone">
      <header className="phone-header">
        <strong>{me.name}</strong>
        <span>
          {score} deep · #{rank}
        </span>
      </header>

      {view.phase === 'lobby' && (
        <section className="center">
          <h2>You're in!</h2>
          <p className="dim">Watch the TV. The dig starts soon.</p>
        </section>
      )}

      {view.phase === 'question' && view.round && (
        <AnswerForm
          key={view.round.number}
          round={view.round}
          yourAnswer={view.yourAnswer}
          send={send}
          clockOffset={clockOffset}
        />
      )}

      {view.phase === 'results' && view.results && <MyResult view={view} meId={me.id} />}

      {view.phase === 'final' && (
        <section className="center">
          <h2>{rank === 1 ? 'You dug deepest!' : `You finished #${rank}`}</h2>
          <p className="big">{score} deep</p>
          <Scoreboard view={view} highlight={me.id} />
        </section>
      )}

      {error && <p className="error">{error.message}</p>}
    </main>
  );
}

function AnswerForm({
  round,
  yourAnswer,
  send,
  clockOffset,
}: {
  round: NonNullable<GameView['round']>;
  yourAnswer: string | null;
  send: (m: ClientMessage) => void;
  clockOffset: number;
}) {
  const now = useServerNow(clockOffset);
  const [text, setText] = useState(yourAnswer ?? '');
  const timeUp = now > round.endsAt;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send({ type: 'answer', text });
  };
  return (
    <section className="stack">
      <h2 className="prompt">{round.text}</h2>
      <Timer endsAt={round.endsAt} now={now} limit={round.timeLimitSec} />
      <form onSubmit={submit} className="stack">
        <input
          autoFocus
          placeholder="Your answer"
          value={text}
          maxLength={MAX_ANSWER}
          disabled={timeUp}
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" disabled={timeUp || !text.trim() || text.trim() === yourAnswer}>
          {yourAnswer ? 'Change answer' : 'Lock it in'}
        </button>
      </form>
      {yourAnswer && <p className="ok">Locked in: {yourAnswer}</p>}
      {timeUp && !yourAnswer && <p className="dim">Time's up.</p>}
    </section>
  );
}

function MyResult({ view, meId }: { view: GameView; meId: string }) {
  const results = view.results!;
  const me = view.players.find((p) => p.id === meId);
  const group = results.groups.find((g) => g.names.includes(me?.name ?? ''));
  const points = results.points[meId] ?? 0;
  return (
    <section className="center">
      <p className="dim">{results.text}</p>
      {group ? (
        <>
          <h2>{group.display}</h2>
          <p className="dim">
            {group.override === 'unlisted'
              ? "That one isn't on the list, so it scores nothing."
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
