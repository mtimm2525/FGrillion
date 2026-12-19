// End-to-end check of answer checking against a running Worker, in a throwaway room:
// a listed prompt refuses off-list answers, and on a review prompt the host accepts,
// merges and turns down answers (with a last guess for the turned-down player).
//   node scripts/smoke-review.mjs [baseUrl]
// PIN from FG_ADMIN_PIN (default: the local dev PIN).
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8787');
const PIN = process.env.FG_ADMIN_PIN ?? 'dev-pin-4821';
const room = `smoke-review-${Date.now()}`;

const content = {
  version: 1,
  prompts: [
    {
      id: 'listed',
      text: 'Name a primary color.',
      onlyListed: true,
      aliases: [['Red'], ['Blue'], ['Yellow']],
    },
    {
      id: 'reviewed',
      text: 'Name a fruit we like.',
      timeLimitSec: 6,
      onlyListed: true,
      review: true,
      aliases: [['Apple'], ['Banana']],
    },
  ],
};
const put = await fetch(new URL(`/api/rooms/${room}/content`, base), {
  method: 'PUT',
  headers: { Authorization: `Bearer ${PIN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(content),
});
if (!put.ok) throw new Error(`upload failed: ${put.status} ${await put.text()}`);

const ws = new URL(base);
ws.protocol = ws.protocol === 'https:' ? 'wss:' : 'ws:';
ws.pathname = `/api/rooms/${room}/ws`;

function client(label) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(ws);
    const c = { label, view: null, errors: [], waiters: [] };
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'state') c.view = msg.view;
      if (msg.type === 'error') c.errors.push(msg.message);
      c.waiters = c.waiters.filter((w) => !w());
    });
    c.close = () => socket.close();
    c.send = (m) => socket.send(JSON.stringify(m));
    c.until = (pred, what, ms = 15000) =>
      new Promise((ok, fail) => {
        const t = setTimeout(() => fail(new Error(`${label}: timed out waiting for ${what}`)), ms);
        const check = () => (pred(c) ? (clearTimeout(t), ok(c), true) : false);
        if (!check()) c.waiters.push(check);
      });
    socket.addEventListener('open', () => resolve(c));
    socket.addEventListener('error', reject);
  });
}
const step = (s) => console.log(`- ${s}`);
const expect = (cond, msg) => {
  if (!cond) {
    console.log(`SMOKE FAILED: ${msg}`);
    process.exit(1);
  }
};

const tv = await client('tv');
tv.send({ type: 'host', pin: PIN });
await tv.until((c) => c.view?.you.role === 'host', 'host');
const [a, b, c] = await Promise.all(['Ann', 'Ben', 'Cal'].map(client));
for (const [p, name] of [
  [a, 'Ann'],
  [b, 'Ben'],
  [c, 'Cal'],
]) {
  p.send({ type: 'join', name });
  await p.until((x) => x.view?.you.role === 'player', 'join');
}

// Round 1: listed. Off-list is refused on the spot; a listed answer counts.
tv.send({ type: 'control', action: 'advance' });
await tv.until((x) => x.view.phase === 'question', 'round 1');
expect(
  a.view.round?.mode === 'listed' || (await a.until((x) => x.view.round?.mode === 'listed', 'mode')),
  'mode',
);
a.send({ type: 'answer', text: 'Purple' });
await a.until((x) => x.errors.some((e) => e.includes("isn't an answer")), 'not-an-answer error');
step('listed prompt refused "Purple"');
a.send({ type: 'answer', text: 'red' });
b.send({ type: 'answer', text: 'Blue' });
c.send({ type: 'answer', text: 'blue' });
await tv.until((x) => x.view.phase === 'results', 'round 1 auto-closes');
expect(
  tv.view.results.groups.every((g) => g.override === null),
  'round 1 groups all valid',
);
step(`round 1: ${tv.view.results.groups.map((g) => `${g.display}x${g.count}`).join(', ')}`);

// Round 2: reviewed.
tv.send({ type: 'control', action: 'advance' });
await tv.until((x) => x.view.phase === 'question' && x.view.round.number === 2, 'round 2');
a.send({ type: 'answer', text: 'Mango' });
b.send({ type: 'answer', text: 'mangoes!' }); // different spelling, merged by the host
c.send({ type: 'answer', text: 'Rocks' });
await a.until((x) => x.view.yourStatus === 'pending', 'Ann pending');
await tv.until(
  (x) => x.view.review?.open && x.view.review.items.length === 3,
  'review opens (all submitted)',
);
expect(!JSON.stringify(a.view).includes('Rocks'), "a player saw someone else's waiting answer");
step(`review open: ${tv.view.review.items.map((i) => i.text).join(', ')}`);

tv.send({ type: 'review', key: 'mango', decision: 'accept' });
await a.until((x) => x.view.yourStatus === 'accepted', 'Ann accepted');
await tv.until((x) => x.view.review?.groups.some((g) => g.display === 'Mango'), 'Mango on the list');
tv.send({
  type: 'review',
  key: 'mangoe',
  decision: 'merge',
  group: tv.view.review.groups.find((g) => g.display === 'Mango').index,
});
await b.until((x) => x.view.yourStatus === 'accepted', 'Ben merged into Mango');
step('accepted Mango, merged "mangoes!" into it');

tv.send({ type: 'review', key: 'rock', decision: 'reject' });
await c.until((x) => x.view.yourStatus === 'last-guess', 'Cal gets a last guess');
expect(c.view.yourRejected === 'Rocks' && c.view.yourDeadline > c.view.serverNow, 'last guess deadline');
c.send({ type: 'answer', text: 'rocks' });
await c.until((x) => x.errors.some((e) => e.includes('already turned down')), 'repeat refused');
c.send({ type: 'answer', text: 'Banana' });
await tv.until((x) => x.view.phase === 'results' && x.view.results.number === 2, 'round 2 closes', 30000);
const r2 = tv.view.results.groups.map((g) => `${g.display}x${g.count}=${g.points}`);
step(`round 2: ${r2.join(', ')}`);
expect(
  r2.some((g) => g.startsWith('Mangox2')),
  'Mango should have 2',
);
expect(
  r2.some((g) => g.startsWith('Bananax1')),
  "Cal's last guess should count",
);

for (const x of [tv, a, b, c]) x.close();
console.log('REVIEW SMOKE OK');
process.exit(0);
