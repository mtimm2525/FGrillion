import { GAME_NAME } from '@fgrillion/shared';
import { apiBase } from './api.ts';
import { useRoom, useWakeLock } from './useRoom.ts';
import { JoinScreen } from './JoinScreen.tsx';
import { HostScreen } from './HostScreen.tsx';
import { PlayerScreen } from './PlayerScreen.tsx';
import { Demo } from './Demo.tsx';

const room =
  new URLSearchParams(window.location.search)
    .get('room')
    ?.toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32) || 'fg';

export function App() {
  if (apiBase === null || new URLSearchParams(window.location.search).has('demo')) return <Demo />;
  return <Room />;
}

function Room() {
  const r = useRoom(room);
  useWakeLock(r.view !== null && r.view.you.role !== 'guest');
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
