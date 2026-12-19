import { useEffect, useState } from 'react';
import { GAME_NAME } from '@fgrillion/shared';
import { DigWorld } from './dig/DigWorld.tsx';
import { DIG_MS } from './dig/world.ts';

const BOTS = ['Pickaxe Pete', 'Shovel Sam', 'Drill Dee', 'Rocky', 'Gem', 'Mole', 'Tunnel Tia', 'Dusty'];
const RING_OF_FIRE = 1600;
const ROUND_MS = DIG_MS + 2600;

const fresh = () => BOTS.map((name, i) => ({ id: `bot-${i}`, name, score: 0 }));

/** No server connected: bots dig rounds forever so the dig view can be seen. */
export function Demo() {
  const [bots, setBots] = useState(fresh);
  const [round, setRound] = useState(0);
  // Rounds spent showing the Ring of Fire once someone reached it (the game's final screen does the same).
  const [atCore, setAtCore] = useState(0);
  const reached = bots.some((b) => b.score >= RING_OF_FIRE);
  useEffect(() => {
    const t = setTimeout(() => {
      setRound((r) => r + 1);
      if (reached && atCore >= 2) {
        setAtCore(0);
        setBots(fresh());
      } else if (reached) {
        setAtCore((n) => n + 1);
      } else {
        setBots((bs) =>
          bs.map((b, i) => ({
            ...b,
            score: b.score + Math.round(Math.random() * 180 + (i < 3 ? 120 : 40)),
          })),
        );
      }
    }, ROUND_MS);
    return () => clearTimeout(t);
  }, [round, reached, atCore]);
  const leader = [...bots].sort((a, b) => b.score - a.score)[0];
  return (
    <>
      <DigWorld
        diggers={bots}
        ringOfFireAt={RING_OF_FIRE}
        follow={reached ? 'core' : 'deepest'}
        tour
        lane={[84, 152]}
        spriteRatio={0.45}
      />
      <main className="tv over-dig">
        <section className="glass stack">
          <h1>{GAME_NAME}</h1>
          <p>Demo mode: no game server connected, so bots are digging.</p>
          <p className="dim">
            {reached
              ? `${leader?.name} reached the Ring of Fire!`
              : `Round ${round} · ${leader?.name} leads at ${leader?.score} deep`}
          </p>
        </section>
      </main>
    </>
  );
}
