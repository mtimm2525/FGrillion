import { useCallback, useEffect, useRef, useState } from 'react';
import { parseServerMessage, type ClientMessage, type GameView } from '@fgrillion/shared';
import { roomSocketUrl } from './api.ts';

export type Connection = 'connecting' | 'open' | 'reconnecting';

const keys = (room: string) => ({ player: `fg:${room}:token`, host: `fg:${room}:host` });

/**
 * One WebSocket to the room, reconnecting with backoff (phones drop sockets when
 * the screen locks). On every (re)connect it rejoins with the saved player token
 * or host token, so a refresh puts you right back in.
 */
export function useRoom(room: string) {
  const [view, setView] = useState<GameView | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [error, setError] = useState<{ message: string; at: number } | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    const url = roomSocketUrl(room);
    if (!url) return;
    const k = keys(room);
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      const socket = new WebSocket(url);
      ws.current = socket;
      socket.addEventListener('open', () => {
        attempt = 0;
        setConnection('open');
        const hostToken = localStorage.getItem(k.host);
        const token = localStorage.getItem(k.player);
        if (hostToken) socket.send(JSON.stringify({ type: 'host', hostToken } satisfies ClientMessage));
        else if (token) socket.send(JSON.stringify({ type: 'join', token } satisfies ClientMessage));
      });
      socket.addEventListener('message', (e) => {
        const msg = typeof e.data === 'string' ? parseServerMessage(e.data) : null;
        if (!msg) return;
        if (msg.type === 'state') {
          setView(msg.view);
          setClockOffset(msg.view.serverNow - Date.now());
          if (msg.view.you.role === 'player') localStorage.setItem(k.player, msg.view.you.token);
        } else if (msg.type === 'hosted') {
          localStorage.setItem(k.host, msg.hostToken);
        } else if (msg.type === 'error') {
          if (msg.code === 'unknown-token' || msg.code === 'kicked') localStorage.removeItem(k.player);
          if (msg.code === 'host-token') localStorage.removeItem(k.host);
          if (msg.code !== 'unknown-token' && msg.code !== 'host-token')
            setError({ message: msg.message, at: Date.now() });
        }
      });
      socket.addEventListener('close', () => {
        if (stopped) return;
        setConnection('reconnecting');
        timer = setTimeout(connect, Math.min(500 * 2 ** attempt++, 5000));
      });
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws.current?.close();
    };
  }, [room]);

  const send = useCallback((msg: ClientMessage) => {
    setError(null);
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
  }, []);

  const leaveHost = useCallback(() => {
    localStorage.removeItem(keys(room).host);
    window.location.reload();
  }, [room]);

  return { view, connection, error, clockOffset, send, leaveHost };
}

/** Re-renders every `ms` and returns the server's current time. */
export function useServerNow(clockOffset: number, ms = 250): number {
  const [now, setNow] = useState(() => Date.now() + clockOffset);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + clockOffset), ms);
    return () => clearInterval(id);
  }, [clockOffset, ms]);
  return now;
}

/**
 * Keep the screen on while `active` (where the browser supports it), so phones don't
 * lock mid-round. Browsers drop the lock when the tab is hidden, so it's re-taken on return.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const take = () => {
      if (stopped || document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (stopped) void l.release();
          else lock = l;
        })
        .catch(() => {
          // Not allowed (e.g. low battery); the game still works.
        });
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [active]);
}
