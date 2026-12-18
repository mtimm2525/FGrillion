import { useEffect, useState } from 'react';
import { GAME_NAME } from '@fgrillion/shared';
import { apiBase, connectRoom, fetchHealth } from './api.ts';

type Status = 'demo' | 'checking' | 'online' | 'offline';

export function App() {
  const [status, setStatus] = useState<Status>(apiBase === null ? 'demo' : 'checking');
  const [connected, setConnected] = useState<number | null>(null);

  useEffect(() => {
    if (apiBase === null) return;
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal)
      .then((h) => setStatus(h?.ok ? 'online' : 'offline'))
      .catch(() => {
        if (!ctrl.signal.aborted) setStatus('offline');
      });
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    if (status !== 'online') return;
    return connectRoom('lobby', (msg) => {
      if (msg.type === 'presence') setConnected(msg.connected);
    });
  }, [status]);

  return (
    <main>
      <h1>{GAME_NAME}</h1>
      <p className="tagline">A lore dig through the FG. Rarer answers dig deeper.</p>
      <img
        className="strip"
        src={`${import.meta.env.BASE_URL}l8-ring-of-fire.png`}
        alt="Pixel art of a ring of burning school supplies in a backyard"
        width={160}
        height={40}
      />
      <p className={`status status-${status}`}>
        {status === 'demo' && 'Demo mode: no game server connected yet.'}
        {status === 'checking' && 'Checking the game server...'}
        {status === 'online' &&
          `Game server online. ${connected === null ? 'Joining the test room...' : `${connected} screen${connected === 1 ? '' : 's'} in the test room.`}`}
        {status === 'offline' && 'Game server unreachable.'}
      </p>
    </main>
  );
}
