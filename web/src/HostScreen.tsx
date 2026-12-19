import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import type { ClientMessage, GameView } from '@fgrillion/shared';
import { joinUrl } from './api.ts';
import { Scoreboard, Timer } from './Scoreboard.tsx';
import { useServerNow } from './useRoom.ts';
import { DigWorld } from './dig/DigWorld.tsx';

interface Props {
  room: string;
  view: GameView;
  send: (m: ClientMessage) => void;
  error: { message: string } | null;
  clockOffset: number;
  leaveHost: () => void;
}

/** The TV: QR code and lobby, the prompt and timer, results, and the host's controls. */
export function HostScreen({ room, view, send, error, clockOffset, leaveHost }: Props) {
  const now = useServerNow(clockOffset);
  const url = joinUrl(room);
  const control = (action: 'advance' | 'close' | 'reset' | 'kick', playerId?: string) =>
    send(playerId ? { type: 'control', action, playerId } : { type: 'control', action });
  const isLast = view.results !== null && view.results.number === view.totalRounds;

  return (
    <>
      <DigWorld
        diggers={view.players}
        ringOfFireAt={view.ringOfFireAt}
        follow={view.phase === 'final' ? 'core' : 'deepest'}
        tour
        lane={[84, 152]}
        focus={0.55}
        spriteRatio={0.45}
      />
      <main className="tv over-dig">
        <header className="tv-header glass">
          <strong>FGrillion</strong>
          <span className="dim">
            {view.round
              ? `Round ${view.round.number} of ${view.round.total}`
              : view.results
                ? `Round ${view.results.number} of ${view.totalRounds}`
                : view.phase === 'final'
                  ? 'Final'
                  : 'Lobby'}
            {view.contentSource === 'example' && ' · practice prompts'}
          </span>
          <span className="dim small">Join: {url.replace(/^https?:\/\//, '')}</span>
        </header>

        {view.phase === 'lobby' && (
          <section className="lobby glass">
            <div className="qr-box">
              <Qr url={url} />
              <p className="big">Scan to join</p>
              <p className="dim small">{url}</p>
            </div>
            <div className="lobby-players">
              <h2>
                {view.players.length} {view.players.length === 1 ? 'digger' : 'diggers'}
              </h2>
              <ul className="chips">
                {view.players.map((p) => (
                  <li key={p.id} className={p.connected ? '' : 'away'}>
                    {p.name}
                    <button className="x" title={`Remove ${p.name}`} onClick={() => control('kick', p.id)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <button
                className="primary"
                disabled={view.players.length === 0}
                onClick={() => control('advance')}
              >
                Start the dig
              </button>
            </div>
          </section>
        )}

        {view.phase === 'question' && view.round && (
          <section className="question glass">
            <p className="dim">{view.round.multiplier !== 1 && `Worth ×${view.round.multiplier}!`}</p>
            <h1 className="prompt">{view.round.text}</h1>
            <Timer endsAt={view.round.endsAt} now={now} limit={view.round.timeLimitSec} />
            <ul className="chips">
              {view.players.map((p) => (
                <li key={p.id} className={p.answered ? 'done' : p.connected ? '' : 'away'}>
                  {p.answered ? '✓ ' : ''}
                  {p.name}
                </li>
              ))}
            </ul>
            {view.review && <ReviewPanel review={view.review} send={send} now={now} />}
            <button
              onClick={() => {
                if (
                  !view.review?.waiting ||
                  window.confirm('Answers still waiting for review will score 0. Close the round?')
                )
                  control('close');
              }}
            >
              Close round now
            </button>
          </section>
        )}

        {view.phase === 'results' && view.results && (
          <section className="results glass">
            <h2 className="prompt small-prompt">{view.results.text}</h2>
            <div className="two-col">
              <ol className="answers">
                {view.results.groups.length === 0 && <li className="dim">Nobody answered.</li>}
                {view.results.groups.map((g) => (
                  <li key={g.display}>
                    <span className="answer">{g.display}</span>
                    <span className="dim small"> {g.names.join(', ')}</span>
                    <span className="points">
                      +{g.points}
                      {g.override && (
                        <span className="badge">
                          {g.override === 'unlisted' ? "didn't count" : g.override}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
              <Scoreboard view={view} />
            </div>
            <button className="primary" onClick={() => control('advance')}>
              {isLast ? 'Final results' : 'Next round'}
            </button>
          </section>
        )}

        {view.phase === 'final' && (
          <section className="final glass">
            <h1>{finalHeadline(view)}</h1>
            <p className="big ring-line">{ringLine(view)}</p>
            <Scoreboard view={view} />
          </section>
        )}

        {error && <p className="error">{error.message}</p>}

        <footer className="tv-footer glass">
          <button
            className="quiet"
            onClick={() => {
              if (window.confirm('Start a new game? Scores reset; players stay.')) control('reset');
            }}
          >
            New game
          </button>
          <button className="quiet" onClick={leaveHost}>
            Leave host mode
          </button>
        </footer>
      </main>
    </>
  );
}

/**
 * Off-list answers on a review prompt. During the round only a count shows (the TV is
 * public, and seeing answers would help people); once answering is over, each waiting
 * answer pops up for the host to accept, merge or turn down.
 */
function ReviewPanel({
  review,
  send,
  now,
}: {
  review: NonNullable<GameView['review']>;
  send: (m: ClientMessage) => void;
  now: number;
}) {
  const guesses = review.lastGuesses.map((g) => (
    <li key={g.name}>
      {g.name} is taking a last guess ({Math.max(0, Math.ceil((g.until - now) / 1000))}s)
    </li>
  ));
  if (!review.open) {
    return review.waiting > 0 ? (
      <p className="dim">
        {review.waiting} {review.waiting === 1 ? 'answer' : 'answers'} to check when time's up
      </p>
    ) : null;
  }
  if (review.items.length === 0) return guesses.length ? <ul className="plain">{guesses}</ul> : null;
  // Portal to <body>: the glass panels' backdrop-filter would otherwise trap position: fixed.
  return createPortal(
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-label="Check answers">
        <h2>Does it count?</h2>
        <p className="dim small">Not on the list. A turned-down player gets one last guess.</p>
        {review.items.map((item) => (
          <ReviewItem key={item.key} item={item} review={review} send={send} />
        ))}
        {guesses.length > 0 && <ul className="plain dim">{guesses}</ul>}
      </div>
    </div>,
    document.body,
  );
}

function ReviewItem({
  item,
  review,
  send,
}: {
  item: NonNullable<GameView['review']>['items'][number];
  review: NonNullable<GameView['review']>;
  send: (m: ClientMessage) => void;
}) {
  const [target, setTarget] = useState('');
  const others = review.items.filter((o) => o.key !== item.key);
  const merge = () => {
    if (target.startsWith('g:'))
      send({ type: 'review', key: item.key, decision: 'merge', group: Number(target.slice(2)) });
    else if (target.startsWith('p:'))
      send({ type: 'review', key: item.key, decision: 'merge', into: target.slice(2) });
  };
  return (
    <div className="review-item">
      <div className="review-what">
        <p className="answer">{item.text}</p>
        <p className="dim small">
          {item.names.join(', ')}
          {item.spellings.length > 1 && ` · also typed as ${item.spellings.slice(1).join(', ')}`}
        </p>
      </div>
      <div className="row">
        <button
          className="ok-btn"
          onClick={() => send({ type: 'review', key: item.key, decision: 'accept' })}
        >
          Counts
        </button>
        <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Same answer as">
          <option value="">Same as…</option>
          {others.length > 0 && (
            <optgroup label="Other answers waiting">
              {others.map((o) => (
                <option key={o.key} value={`p:${o.key}`}>
                  {o.text}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="On the list">
            {review.groups.map((g) => (
              <option key={g.index} value={`g:${g.index}`}>
                {g.display}
              </option>
            ))}
          </optgroup>
        </select>
        <button disabled={!target} onClick={merge}>
          Merge
        </button>
        <button
          className="bad-btn"
          onClick={() => send({ type: 'review', key: item.key, decision: 'reject' })}
        >
          Doesn't count
        </button>
      </div>
    </div>
  );
}

function finalHeadline(view: GameView): string {
  const top = view.players[0];
  if (!top) return 'Game over';
  const leaders = view.players.filter((p) => p.score === top.score).map((p) => p.name);
  return leaders.length > 1 ? `${leaders.join(' & ')} tied for deepest!` : `${top.name} dug deepest!`;
}

function ringLine(view: GameView): string {
  const at = view.ringOfFireAt;
  const made = at === null ? [] : view.players.filter((p) => p.score >= at).map((p) => p.name);
  if (made.length === 0) return 'Nobody reached the Ring of Fire. It burns on, waiting.';
  return `Reached the Ring of Fire: ${made.join(', ')}`;
}

function Qr({ url }: { url: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { margin: 1, scale: 1, errorCorrectionLevel: 'M' }).then((s) => {
      if (live) setSrc(s);
    });
    return () => {
      live = false;
    };
  }, [url]);
  return src ? <img className="qr" src={src} alt={`QR code for ${url}`} /> : <div className="qr" />;
}
