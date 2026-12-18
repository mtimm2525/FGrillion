import { useState, type FormEvent } from 'react';
import { ADMIN_NAME, GAME_NAME, MAX_NAME, type ClientMessage } from '@fgrillion/shared';

export function JoinScreen({ send, error }: { send: (m: ClientMessage) => void; error: string | null }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const isHost = name.trim().toLowerCase() === ADMIN_NAME;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isHost) send({ type: 'host', pin });
    else if (name.trim()) send({ type: 'join', name });
  };

  return (
    <main className="center join">
      <h1>{GAME_NAME}</h1>
      <p className="tagline">A lore dig through the FG. Rarer answers dig deeper.</p>
      <img
        className="strip"
        src={`${import.meta.env.BASE_URL}l8-ring-of-fire.png`}
        alt="Pixel art of a ring of burning school supplies in a backyard"
        width={160}
        height={40}
      />
      <form onSubmit={submit} className="stack">
        <input
          autoFocus
          placeholder="Your name"
          value={name}
          maxLength={MAX_NAME}
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
        />
        {isHost && (
          <input
            type="password"
            inputMode="numeric"
            placeholder="Host PIN"
            value={pin}
            autoComplete="off"
            onChange={(e) => setPin(e.target.value)}
          />
        )}
        <button type="submit" disabled={isHost ? !pin : !name.trim()}>
          {isHost ? 'Host on this screen' : 'Join'}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </main>
  );
}
