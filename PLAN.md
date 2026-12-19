# FGrillion — Build Plan

A one-night, FG-only rare-answer trivia game, **played in person**. Everyone is in the same room: the TV shows every player digging side by side, and each phone shows that player's own dig. Each round, everyone gets an FG prompt and 25 seconds to answer. The rarer your answer among the group, the deeper you dig through 8 layers of FG lore (see [THEME.md](THEME.md)).

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Play setup | In person: a TV (admin view) plus everyone's phone | Shared screen for the show; phones for private answers and your own dig |
| Flow | Live rounds: the admin starts each prompt, 25 s to answer, the round closes, everyone digs | Jackbox-style energy; the dig *is* the reveal |
| Joining | Open the link, type your name | No accounts; a token in `localStorage` lets a refresh rejoin you |
| Admin | Joining with the admin name asks for a PIN, which is checked against a Cloudflare secret | The repo is public, so the name alone can't be the password |
| Scoring | Rarity among the room + hardcoded aliases and overrides | Real frequencies drive most points; inside jokes get set values |
| Group size | 9–15 | Enough for frequency scoring to mean something |
| Stack | TypeScript everywhere: React (Vite) front end, Hono on Cloudflare Workers, one Durable Object per game | Free, always on, HTTPS built in, WebSockets for live updates, no homelab |
| Hosting | Front end on GitHub Pages; API and game room on Cloudflare | Both deploy from CI on push to `main` |
| Art | Original pixel art: 8 layer strips stacked into one tall dig world | Already drawn (THEME.md); rendered from `art/` scripts |
| Repo | Public on GitHub | Free Pages; see "Secrets" |
| Admin plays? | Yes | See "Fairness" |

## Game flow

1. **Lobby.** The TV shows the join link/QR code and everyone who's in. Players open the link and type their names. The admin types the admin name plus PIN on the TV device.
2. **Round** (repeat for each prompt):
   1. The admin taps **Start**. The prompt appears on phones and on the TV, with a 25 s timer run by the server.
   2. Players type an answer and submit. The TV shows who has answered, not what they answered.
   3. The round closes when time runs out or everyone has answered.
   4. **Scoring:** the server normalizes answers, applies the hardcoded aliases, counts frequencies and applies overrides.
   5. **Dig:** every digger drops by their points for the round. The TV animates all of them at once; each phone animates its owner. The TV then shows the answer breakdown (common → rare, with names).
3. **Final.** The last dig, then a leaderboard from shallowest to deepest. Whoever reaches the Ring of Fire gets a moment.

Optional between rounds (stretch): the admin gets 20 seconds to merge two spellings the aliases missed before points lock.

## The dig view

- **The world:** the 8 layer strips (160×40 px each) stacked top to bottom into a 160×320 px world, with a few rows of dirt between layers for digging through. It's scaled by a whole number to fill the screen width (`image-rendering: pixelated`). Entering a new layer shows its name and caption.
- **Diggers:** a small original pixel digger per player, each in a different color, with a name tag. Points convert to depth in pixels: `depth = points × k`. `k` is set at game start from the player and prompt counts, so a strong player can realistically reach the Ring of Fire (the tuning lives in the private content file).
- **Phone:** one full-width column. The camera follows you and shows your depth, rank and current layer.
- **TV:** one column per player, side by side. **Camera rule:** if every digger fits on screen, frame them all. Once the spread is too large, follow the deepest group (the leader plus anyone close behind). Players who fall off the top get pinned name tags showing their depth. The camera eases, never jumps.
- All art and animation are our own. The rare-answer descent is the genre; nothing is copied from Krillion's look.

## Scoring model

For a prompt answered by `N` players, an answer given by `c` of them (after normalization and alias merging):

```
points = round(100 · log2(N / c))          if c ≥ 2
points = round(100 · log2(max(2, P)))      if c = 1   (P = players in the game)
```

- Surprisal (−log p) adds up across prompts, so the running total works as a depth. With 12 players all answering, a unique answer ≈ 358, an answer half the room gave ≈ 100, an answer everyone gave = 0.
- A unique answer always gets the game's maximum, even if few others answered (a solo test scores 100, not 0). Shared answers can't reach it, so rarer always scores more and the most common scores least.
- A blank, invalid or timed-out answer scores 0.
- **Overrides** (hardcoded in the content file, applied after frequency scoring): `fixed` (worth exactly X), `bonus`, `multiplier`, `invalid` (forced to 0), plus an optional per-prompt multiplier.
- The engine is a **pure function** `(content, answers) → results` in `shared/`, fully unit-tested.

## Architecture

```
web/      Vite + React + TS: phone view, TV/admin view, dig renderer (GitHub Pages)
server/   Hono on Cloudflare Workers + the GameRoom Durable Object (WebSockets, SQLite storage)
shared/   types, zod schemas, message protocol, scoring engine
content/  example.ts (committed dummy data) + fg.private.ts (gitignored real content)
art/      layer strips and digger sprites as code → PNGs for web/public
```

- **GameRoom Durable Object:** one instance per game and the single source of truth. It holds players, the current round, answers and scores in its built-in SQLite, runs the round timer with alarms, and broadcasts state to every connected WebSocket (phones + TV). A refresh reconnects and gets the current state.
- **Protocol:** typed JSON messages, validated with zod on both ends. Client → server: `join`, `answer`, `admin:start`, `admin:next`. Server → client: `state` snapshots plus `round:results`. One state machine: `lobby → prompt → scoring → dig → … → final`.
- **Hono Worker:** HTTP routes (`/api/health`, `/api/rooms/:id/ws` upgrade, admin content upload) in front of the Durable Object.
- **Web:** gets the API URL from `VITE_API_URL` at build time. Without it, the site runs in **demo mode**: a fake room with bots, so the Pages site always shows the dig.
- **Local dev:** `wrangler dev` runs the Worker and Durable Object locally; Vite proxies `/api` (and WebSockets) to it. Room logic stays in pure TS for unit tests; `scripts/smoke-room.mjs` exercises the real Durable Object.

## Secrets: nothing spoilable in the repo or the bundle

- Real prompts, aliases, overrides and depth tuning live in `content/fg.private.ts`, which is **gitignored**. Before the night, a local script validates the file and uploads it to the game room through an admin endpoint (PIN required). It's stored only in the Durable Object, so CI can deploy code without ever seeing content.
- The admin PIN is a Cloudflare secret (`wrangler secret put ADMIN_PIN`), never in git.
- Phones receive a prompt only when its round starts, and the overrides never leave the server.

## Fairness (admin also plays)

You write the overrides before the game, so you know the bonus answers. To keep it fun:
1. Keep overrides to inside jokes and corrections, and let the group veto any that favor you.
2. Before the first round, post `sha256(fg.private.ts)` in the group chat as a commitment; share the file afterward so anyone can verify nothing changed mid-game.
3. Optionally, have a friend write the overrides for prompts you care about.

## Phases

Each phase ends with something runnable and a commit.

### Phase 0 — Tooling ✅
- npm workspaces (`web`, `server`, `shared`), TypeScript strict, ESLint + Prettier, Vitest. (I switched from pnpm because it needs admin rights to install here, and npm comes with Node.)
- `CLAUDE.md`; `.gitattributes` for LF line endings.
- GitHub Actions: lint, typecheck, test and build on every push; deploy `web/` to Pages on `main`.

### Phase 1 — Cloudflare foundation ✅
- **You:** create a free Cloudflare account and an API token for deploys, and add the token as a GitHub secret. Claude doesn't handle credentials.
- Swap Fastify for Hono on Workers; add a hello-world `GameRoom` Durable Object that counts WebSocket connections.
- `wrangler dev` locally; route tests with Hono's `app.request()`; a WebSocket smoke script for the real Durable Object (the Workers Vitest pool doesn't support Vitest 5 yet); CI deploys the Worker on `main`.
- **Done when:** the Pages site connects to the deployed Worker and shows "server online."

### Phase 2 — Content (code ✅, prompts: yours)
- Write the prompts (aim for 7–10): FG-specific and open-ended, with a wide spread of plausible answers. Bad prompt: "Who's the oldest?" (one answer). Good prompt: "Name something someone in the FG has broken."
- Content schema in `shared/` (zod): prompts, time limit, multipliers, alias groups, `onlyListed` answer lists (an off-list answer is refused on the spot so the player tries again; with `review`, it goes to the host to accept, merge or turn down, and a turned-down player gets one last guess), overrides, and `depth.ringOfFire` (a fraction of the max possible score, turned into points from the player count when the game starts). Real game: 7 objective prompts; everyone answers all of them; the Ring of Fire must at least appear on screen (final view), ideally reached by the top 2-3.
- An upload script plus an admin endpoint. The room keeps only the validated content and its hash; `GET /api/rooms/:room/content` publicly shows the prompt count and hash (never the prompts), so anyone can check the commitment. Five wrong PINs lock uploads for 10 minutes.
- **Done when:** the private file validates and uploads to a local room.

### Phase 3 — Scoring engine ✅
- `normalize()`: case, whitespace, punctuation, articles, simple plurals.
- Aliases → frequency → points → overrides → per-player totals → ranking with ties.
- **Done when:** table-driven tests cover normalization, aliases, overrides, blanks, ties and N = 1.

### Phase 4 — Game room ✅
- Durable Object state machine, server-side timer via alarms, join/rejoin with tokens, admin PIN check, broadcasts.
- **Done when:** a scripted 12-bot game runs end to end against `wrangler dev` in a test.

### Phase 5 — Art pipeline + dig renderer ✅
- ✅ `web/src/dig/`: `DigWorld` fills the screen behind the UI: 8 strips with dirt between, our own miner sprite (two-frame pick swing, a color per player), tunnels, and a camera that glides with whole-number pixel scaling. TV: tours the pack, then follows the deepest; the final screen pans to the Ring of Fire. Phone: follows its owner, then the core at the end.
- ✅ Depth: layers 1–7 each span `ringOfFireAt / 7` points; reaching `ringOfFireAt` lands you in the Ring of Fire.
- ✅ Demo mode (Pages without a server, or `?demo`): bots dig rounds and stop at the Ring of Fire.
- ✅ Layer art in `web/src/assets/layers/`: layers 1–7 exported from Figma (160×40, 1×), layer 8 written by `npm run art`. A missing strip falls back to a palette stand-in.

### Phase 6 — Phone view (basic version ✅; dig animation comes with Phase 5)
- Join with name → wait → prompt + timer + answer box → own dig animation → next round. Rejoin on refresh.
- **Done when:** you can play a full game on your phone against the deployed room.

### Phase 7 — TV / admin view (basic version ✅: name `admin` + PIN, QR lobby, controls, results, scoreboard)
- Admin login (name + PIN), lobby with join link/QR code, Start/Next controls, answered-or-not indicators, side-by-side digs with the camera rule, answer breakdown, final leaderboard.
- **Done when:** a full game runs with the TV on one device and 3+ phones.

### Phase 8 — Polish + dry run
- Layer-entry banners with captions, a Ring of Fire moment, sounds (optional), reconnect handling, rate limits.
- Dry run with 2–3 people who won't spoil the prompts (or bots plus yourself).
- **Done when:** a dry run on real phones, over mobile data and Wi-Fi, passes.

### Phase 9 — Game night
- Runbook: upload content → post the commitment hash → TV on → everyone joins → play → share the content file.

## Risks / open questions

- **Content is the real risk, not code.** Prompts that funnel everyone to one answer make dull digs. Test prompts on someone outside the FG.
- **Spelling variants in live rounds:** with no review step, the alias list has to be good. The optional between-round merge is the safety net.
- **Venue Wi-Fi:** phones only need to reach Cloudflare, so mobile data works as a backup.
- **Game-night date:** sets how much stretch scope is realistic.
- Check Cloudflare's current free-tier limits for Workers and Durable Objects in Phase 1; a single one-night game is tiny, but confirm before relying on it.
