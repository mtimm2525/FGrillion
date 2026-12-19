// End-to-end check against a running Worker: a host and bots play a whole game.
//   node scripts/smoke-game.mjs [baseUrl] [--bots N]
// Uses a fresh throwaway room. PIN from FG_ADMIN_PIN (default: the local dev PIN).
const args = process.argv.slice(2);
const botsAt = args.indexOf('--bots');
const BOTS = botsAt >= 0 ? Number(args[botsAt + 1]) : 4;
// The first argument that isn't a flag or the value after --bots.
const base = new URL(
  args.find((a, i) => !a.startsWith('--') && (botsAt < 0 || i !== botsAt + 1)) ?? 'http://127.0.0.1:8787',
);
console.log(`target ${base.origin}`);
const PIN = process.env.FG_ADMIN_PIN ?? 'dev-pin-4821';
const room = `smoke-${Date.now()}`;

const health = await (await fetch(new URL('/api/health', base))).json();
console.log('health', health);
base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
base.pathname = `/api/rooms/${room}/ws`;

function client(label) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base);
    const c = { ws, label, view: null, errors: [], waiters: [] };
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'state') c.view = msg.view;
      if (msg.type === 'hosted') c.hostToken = msg.hostToken;
      if (msg.type === 'error') c.errors.push(msg.message);
      c.waiters = c.waiters.filter((w) => !w());
    });
    c.send = (m) => ws.send(JSON.stringify(m));
    c.until = (pred, what) =>
      new Promise((ok, fail) => {
        const t = setTimeout(() => fail(new Error(`${label}: timed out waiting for ${what}`)), 8000);
        const check = () => (pred(c) ? (clearTimeout(t), ok(c), true) : false);
        if (!check()) c.waiters.push(check);
      });
    ws.addEventListener('open', () => resolve(c));
    ws.addEventListener('error', reject);
  });
}

const fail = (msg) => {
  console.log(`SMOKE FAILED: ${msg}`);
  process.exit(1);
};

const tv = await client('tv');
tv.send({ type: 'host', pin: 'wrong-pin' });
await tv.until((c) => c.errors.length > 0, 'wrong-PIN error');
tv.send({ type: 'host', pin: PIN });
await tv.until((c) => c.view?.you.role === 'host', 'host role');

const bots = [];
for (let i = 0; i < BOTS; i++) {
  const b = await client(`bot${i}`);
  b.send({ type: 'join', name: `Bot ${i}` });
  await b.until((c) => c.view?.you.role === 'player', 'join');
  bots.push(b);
}
const dup = await client('dup');
dup.send({ type: 'join', name: 'bot 0' });
await dup.until((c) => c.errors.length > 0, 'duplicate-name error');
dup.ws.close();
await tv.until((c) => c.view.players.length === BOTS, 'players in lobby');
console.log(`lobby: ${tv.view.players.map((p) => p.name).join(', ')}`);

// A bot that reconnects with its token gets the same player back.
const token = bots[0].view.you.token;
bots[0].ws.close();
bots[0] = await client('bot0b');
bots[0].send({ type: 'join', token });
await bots[0].until((c) => c.view?.you.name === 'Bot 0', 'rejoin by token');

const answers = ['tacos', 'Taco', 'pizza', 'sushi', 'tacos', 'ramen'];
tv.send({ type: 'control', action: 'advance' });
for (let round = 1; ; round++) {
  await tv.until((c) => c.view.phase === 'question' && c.view.round.number === round, `round ${round}`);
  if (round === 1) {
    const peek = JSON.stringify(bots[1].view);
    if (tv.view.round.total !== 7) fail(`expected 7 practice prompts, got ${tv.view.round.total}`);
    if (tv.view.contentSource !== 'example') fail('expected practice content');
    bots.forEach((b, i) => b.send({ type: 'answer', text: answers[i % answers.length] }));
    if (peek.includes('Bot 0"') && peek.includes('tacos')) fail('answers leaked during the round');
  } else if (round === 2) {
    bots.slice(1).forEach((b, i) => b.send({ type: 'answer', text: `thing ${i}` }));
    tv.send({ type: 'control', action: 'close' }); // host closes early
  } else {
    bots.forEach((b) => b.send({ type: 'answer', text: `r${round} ${b.label}` }));
  }
  await tv.until((c) => c.view.phase === 'results' && c.view.results.number === round, `results ${round}`);
  const r = tv.view.results;
  console.log(`round ${round}: ${r.groups.map((g) => `${g.display}×${g.count}=${g.points}`).join(' | ')}`);
  if (round === 1) {
    const taco = r.groups.find((g) => g.display.toLowerCase().startsWith('taco'));
    if (!taco || taco.count < 2) fail('tacos/Taco should merge');
  }
  tv.send({ type: 'control', action: 'advance' });
  if (round === tv.view.totalRounds) break;
}
await tv.until((c) => c.view.phase === 'final', 'final');
const scores = tv.view.players.map((p) => `${p.name} ${p.score}`).join(', ');
console.log(`final: ${scores}`);
await bots[2].until((c) => c.view.phase === 'final', 'final on a phone');
const mine = bots[2].view;
if (mine.you.role !== 'player' || mine.phase !== 'final') fail('player did not reach final');
if (JSON.stringify(mine).includes(bots[3].view.you.token)) fail("a player saw another player's token");

tv.send({ type: 'control', action: 'reset' });
await tv.until((c) => c.view.phase === 'lobby' && c.view.players.every((p) => p.score === 0), 'reset');
for (const c of [tv, ...bots]) c.ws.close();
console.log('SMOKE OK');
process.exit(0);
