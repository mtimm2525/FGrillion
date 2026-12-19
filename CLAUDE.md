# FGrillion

A one-night, friend-group ("FG") rare-answer trivia game, played in person: the TV shows everyone digging, and each phone shows its owner's dig. Live rounds run on a Cloudflare Durable Object. See PLAN.md for the build plan and THEME.md for the 8-layer "lore dig" art theme.

## Layout
- `shared/`: types and the scoring engine (pure TS, no I/O). Imported as `@fgrillion/shared` straight from source; there's no build step.
- `server/`: Hono on Cloudflare Workers (`src/app.ts`, tested with `app.request()` and a fake env) plus the `GameRoom` Durable Object (`src/game-room.ts`, which uses the WebSocket hibernation API). Config lives in `wrangler.jsonc`; after editing it, run `npm run types -w server` to regenerate `worker-configuration.d.ts`.
- `web/`: Vite + React front end. It deploys to GitHub Pages at `/FGrillion/`, and runs in demo mode when `VITE_API_URL` is unset in a production build.
- `art/`: pixel-art layer strips as code (`art/layers/*.mjs`); `npm run art` renders them to `art/out/`.
- `content/`: game content. `*.private.*` files hold real prompts and overrides and are gitignored. Never commit them, and never import them from `web/`.

## Commands (npm workspaces, Node 22)
- `npm run dev`: `wrangler dev` on :8787 and Vite on :5173 (proxies `/api`, WebSockets included). Vite binds `localhost`, so use `localhost`, not 127.0.0.1.
- `node scripts/smoke-game.mjs [url] [--bots N]`: a host and bots play a full game in a throwaway room against a running Worker (local or deployed; PIN from `FG_ADMIN_PIN`, default the local dev PIN).
- `node scripts/smoke-review.mjs [url]`: answer checking end to end (listed prompts refuse off-list answers; the host accepts, merges or turns down answers on review prompts).
- The Durable Object isn't unit-tested in the Workers runtime: `@cloudflare/vitest-pool-workers` needs Vitest 4 and this repo uses Vitest 5. Keep room logic in pure TS (tested with Vitest), and use the smoke script for the real thing.
- `npm run content:check [-- --show] [file]`: validate content (default `content/fg.private.ts`) and print the sha256 commitment. `npm run content:upload -- [--url U] [--room R]` uploads it with the admin PIN (asked for without echo, or `FG_ADMIN_PIN`). Local `wrangler dev` reads the PIN from `server/.dev.vars` (copy `.dev.vars.example`).
- `npm test`: Vitest across all packages. `npm run test:watch` while working.
- `npm run lint`, `npm run typecheck`, `npm run format`
- `npm run check`: lint, typecheck, test and build. This is what CI runs; run it before pushing.

## Conventions
- TypeScript strict, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Relative imports include the `.ts` extension.
- Keep scoring and game logic in `shared/` as pure functions with table-driven tests. `shared/src/game.ts` is the game state machine; `GameRoom` only persists state, checks roles, runs the timer alarm and broadcasts `viewFor()` per socket. Anything a screen sees goes through `viewFor()`.
- The repo is public: nothing spoilable (prompts, answers, overrides, depth tuning) goes in git or in the web bundle. Content reaches the game room only through the PIN-protected upload; the admin PIN is a Cloudflare secret.
- All art and characters are original. Real games, brands and characters show up only as our own nods, never as copies.
- Pixel art scales by whole numbers with `image-rendering: pixelated`.
