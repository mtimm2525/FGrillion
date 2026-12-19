import type { GameView } from '@fgrillion/shared';

/** Depth bars until the dig view exists (Phase 5). */
export function Scoreboard({ view, highlight }: { view: GameView; highlight?: string }) {
  // Full bar = reached the Ring of Fire.
  const bottom = view.ringOfFireAt ?? Math.max(1, ...view.players.map((p) => p.score));
  return (
    <ol className="scoreboard">
      {view.players.map((p, i) => (
        <li key={p.id} className={p.id === highlight ? 'me' : undefined}>
          <span className="rank">{i + 1}</span>
          <span className="name">
            {p.name}
            {!p.connected && <span className="dim"> (away)</span>}
          </span>
          <span className="bar">
            <span style={{ width: `${Math.min(100, (100 * p.score) / bottom)}%` }} />
          </span>
          <span className="score">{p.score}</span>
        </li>
      ))}
    </ol>
  );
}

export function Timer({ endsAt, now, limit }: { endsAt: number; now: number; limit: number }) {
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <div className={`timer${left <= 5 ? ' urgent' : ''}`}>
      <span>{left}</span>
      <span className="timer-bar" style={{ width: `${(100 * left) / limit}%` }} />
    </div>
  );
}
