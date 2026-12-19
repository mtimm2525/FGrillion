import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { ClientMessage, GameView } from '@fgrillion/shared';
import { joinUrl } from './api.ts';
import { Scoreboard, Timer } from './Scoreboard.tsx';
import { useServerNow } from './useRoom.ts';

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
    <main className="tv">
      <header className="tv-header">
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
        <section className="lobby">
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
        <section className="question">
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
          <button onClick={() => control('close')}>Close round now</button>
        </section>
      )}

      {view.phase === 'results' && view.results && (
        <section className="results">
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
                        {g.override === 'unlisted' ? 'not on the list' : g.override}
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
        <section className="final">
          <h1>{view.players[0] ? `${view.players[0].name} dug deepest!` : 'Game over'}</h1>
          <Scoreboard view={view} />
        </section>
      )}

      {error && <p className="error">{error.message}</p>}

      <footer className="tv-footer">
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
  );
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
