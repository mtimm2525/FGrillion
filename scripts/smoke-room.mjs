// Smoke test against a running Worker: two sockets join a room and see presence.
//   node scripts/smoke-room.mjs [baseUrl]   (default http://127.0.0.1:8787)
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8787');
const health = await (await fetch(new URL('/api/health', base))).json();
console.log('health', health);

base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
base.pathname = `/api/rooms/smoke-${Date.now()}/ws`;

const open = (label) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(base);
    const seen = [];
    ws.addEventListener('message', (e) => {
      seen.push(JSON.parse(e.data));
      console.log(label, e.data);
    });
    ws.addEventListener('open', () => resolve({ ws, seen }));
    ws.addEventListener('error', reject);
  });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const a = await open('A');
await wait(300);
const b = await open('B');
await wait(300);
a.ws.send(JSON.stringify({ type: 'ping' }));
a.ws.send('garbage');
await wait(300);
b.ws.close();
await wait(500);

const ok =
  a.seen.some((m) => m.type === 'presence' && m.connected === 2) &&
  a.seen.some((m) => m.type === 'pong') &&
  a.seen.some((m) => m.type === 'error') &&
  a.seen.at(-1)?.type === 'presence' &&
  a.seen.at(-1).connected === 1;
a.ws.close();
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
process.exit(ok ? 0 : 1);
