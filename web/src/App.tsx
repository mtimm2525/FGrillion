import { GAME_NAME } from '@fgrillion/shared';
import { apiBase } from './api.ts';
import { useRoom } from './useRoom.ts';
import { JoinScreen } from './JoinScreen.tsx';
import { HostScreen } from './HostScreen.tsx';
import { PlayerScreen } from './PlayerScreen.tsx';

const room =
  new URLSearchParams(window.location.search)
    .get('room')
    ?.toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32) || 'fg';

export function App() {
  if (apiBase === null) {
    return (
      <main className="center">
        <h1>{GAME_NAME}</h1>
        <p>Demo mode: no game server connected.</p>
      </main>
    );
  }
  return <Room />;
}

function Room() {
  const r = useRoom(room);
  const banner = r.connection === 'reconnecting' && <div className="banner">Reconnecting...</div>;
  if (!r.view) {
    return (
      <main className="center">
        <h1>{GAME_NAME}</h1>
        <p>Connecting...</p>
      </main>
    );
  }
  const you = r.view.you;
  return (
    <>
      {banner}
      {you.role === 'host' ? (
        <HostScreen room={room} {...r} view={r.view} />
      ) : you.role === 'player' ? (
        <PlayerScreen {...r} view={r.view} me={you} />
      ) : (
        <JoinScreen send={r.send} error={r.error?.message ?? null} />
      )}
    </>
  );
}
