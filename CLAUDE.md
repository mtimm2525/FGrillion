# FGrillion

A one-night, friend-group ("FG") rare-answer trivia game, played in person: the TV shows everyone digging, and each phone shows its owner's dig. Live rounds run on a Cloudflare Durable Object. See PLAN.md for the build plan and THEME.md for the 8-layer "lore dig" art theme.

## Layout
- `shared/`: types and the scoring engine (pure TS, no I/O). Imported as `@fgrillion/shared` straight from source; there's no build step.
- `server/`: currently a Fastify placeholder with `/api/health`. Phase 1 replaces it with Hono on Cloudflare Workers plus a `GameRoom` Durable Object (see PLAN.md).
- `web/`: Vite + React front end. It deploys to GitHub Pages at `/FGrillion/`, and runs in demo mode when `VITE_API_URL` is unset in a production build.
- `art/`: pixel-art layer strips as code (`art/layers/*.mjs`); `npm run art` renders them to `art/out/`.
- `content/`: game content. `*.private.*` files hold real prompts and overrides and are gitignored. Never commit them, and never import them from `web/`.

## Commands (npm workspaces, Node 22)
- `npm run dev`: server on :3001 and Vite on :5173 (proxies `/api`). Vite binds `localhost`, so use `localhost`, not 127.0.0.1.
- `npm test`: Vitest across all packages. `npm run test:watch` while working.
- `npm run lint`, `npm run typecheck`, `npm run format`
- `npm run check`: lint, typecheck, test and build. This is what CI runs; run it before pushing.

## Conventions
- TypeScript strict, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Relative imports include the `.ts` extension.
- Keep scoring and game logic in `shared/` as pure functions with table-driven tests.
- The repo is public: nothing spoilable (prompts, answers, overrides, depth tuning) goes in git or in the web bundle. Content reaches the game room only through the PIN-protected upload; the admin PIN is a Cloudflare secret.
- All art and characters are original. Real games, brands and characters show up only as our own nods, never as copies.
- Pixel art scales by whole numbers with `image-rendering: pixelated`.
