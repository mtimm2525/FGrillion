# FGrillion — Build Plan

A one-night, FG-only rare-answer trivia game. Everyone answers FG prompts on their own device ahead of (or at the start of) the night; answers are scored by how rare they are among the group, plus hand-tuned values from the host; scores are revealed together at the end as a show.

## Decisions so far

| Decision | Choice | Why |
|---|---|---|
| Play setup | Remote, own devices | Friends join from anywhere via a link |
| Scoring source | Group frequencies (from everyone's submissions) + host overrides | Real data drives most points; host adds inside-joke bonuses / corrections |
| Group size | 9–15 | Big enough that frequency scoring is meaningful |
| Stack | TypeScript + React (Vite), small Node server, SQLite | Industry-transferable; one deployable unit |
| Design | Original pixel art, built in Figma, themed on the FG | Pixel look the group likes; Figma's grid makes it manageable for a non-artist |
| Hosting (API) | Homelab: Linux + Docker, public IP, reached over SSH | Free, full control, SQLite persistence is just a local file |
| Hosting (web) | GitHub Pages, auto-deployed from `main` | Live preview of progress from day one, free on a public repo |
| Repo | Public on GitHub | Required for free Pages; see "Secrets" below |
| Host plays? | Yes | Handled by the fairness protocol below |

## Secrets: nothing spoilable in the repo or the bundle

The repo and everything Pages serves are public, and friends can read the JS bundle.

- Real prompts, aliases and overrides live in `content/fg.private.ts` — **gitignored**, copied to the homelab by hand (scp). The repo carries `content/example.ts` with dummy data so builds and tests work.
- The front end never contains content. It fetches one prompt at a time from the API after the player joins; the override list never leaves the server.
- `/api/results` returns 403 until the host flips "revealed".

## Fairness protocol (host also plays)

1. You submit your own answers **before** writing any overrides; the server locks your submission like anyone else's.
2. After all submissions lock, write the overrides, then post `sha256(fg.private.ts)` in the group chat **before** the reveal — a hash commitment.
3. After the reveal, share the file; anyone can re-hash it to check you didn't tweak scoring mid-show.

This doesn't erase your edge (you saw everyone's answers while reviewing), so keep overrides to inside-joke bonuses and corrections, and let the group veto any that favor you.

## Game flow

1. **Submit phase** (async, any time before the night): player opens link → enters name + room code → answers N prompts, ~25 s each → "You're done, see you at the reveal."
2. **Review phase** (host only): submissions locked; host reviews unmatched answers, merges aliases ("Tim's car" = "the civic"), marks invalid ones, sets overrides.
3. **Reveal phase** (live, on a call): host steps through each prompt — answer distribution from most common to rarest, who said what, points awarded — then the final depth leaderboard.

## Scoring model

For a prompt answered by `N` players, an answer given by `c` of them (after normalization + alias merging):

```
points = round(100 · log2(N / c))
```

- Surprisal (−log p) is additive across prompts → total = "depth".
- With N = 12: unique answer ≈ 358, half the group ≈ 100, everyone ≈ 0.
- Invalid / blank → 0.

Host overrides (hardcoded in a content file, applied after frequency scoring):

- `fixed`: answer is worth exactly X (inside jokes, "the correct answer").
- `bonus` / `multiplier`: on top of frequency score.
- `invalid`: forced to 0 even if unique.
- Optional per-prompt multiplier (e.g. final prompt worth 2×).

The scoring engine is a **pure function** `(content, submissions) → results` with no I/O, so it's fully unit-testable and re-runnable whenever the host edits overrides.

## Architecture

```
web/      Vite + React + TS   (player app, host console, reveal screen)
server/   Node + TS (Fastify or Hono), SQLite (better-sqlite3 / Drizzle)
shared/   types, zod schemas, scoring engine (used by server + tests)
content/  example.ts (committed dummy data) + fg.private.ts (gitignored real prompts, aliases, overrides)
```

- **Web** (`web/`) is a static build deployed to GitHub Pages by a GitHub Actions workflow on every push to `main`. It reads the API location from `VITE_API_URL`; when that's unset it runs in **demo mode** against mock data, so the Pages site always shows something playable.
- **API** (`server/`) is one Docker image run on the homelab. It must be HTTPS (a Pages site can't call a plain-HTTP API: mixed content) and must allow the Pages origin via CORS.
- Pages details: Vite `base: "/FGrillion/"`, and hash routing (or a copied `404.html`) because Pages has no SPA fallback.
- **Fallback** if the homelab isn't back in time: run the same container on a free container host, or swap the data layer for a hosted Postgres. Decide by the date set for Phase 8.
- **No accounts.** Join with display name + room code; server returns a player token stored in `localStorage` so a refresh resumes where you left off.
- **Host auth:** a secret in an env var, sent as a header to `/host/*` routes. Fine for friends; not real security.
- **Timer:** server records when each prompt was served; answers arriving well past 25 s (+ grace) are flagged, not rejected — the host decides.
- **Reveal sync:** v1 = host screen-shares the reveal page on the call (no realtime code). Stretch = Server-Sent Events so each player's device follows along and highlights their own answer.

### API sketch

| Route | Who | Purpose |
|---|---|---|
| `POST /api/join` | player | name + room code → player token |
| `GET /api/prompt/next` | player | next unanswered prompt, starts its timer |
| `POST /api/answer` | player | submit answer for current prompt |
| `GET /host/submissions` | host | all raw answers, grouped by normalized form |
| `POST /host/lock` | host | close submissions |
| `GET /host/results` | host | run scoring engine, return full results |
| `GET /api/results` | anyone | results, only after host flips "revealed" |

## Phases

Each phase ends with something runnable and a commit.

### Phase 0 — Tooling ✅
- npm workspaces (`web`, `server`, `shared`), TypeScript strict, ESLint + Prettier, Vitest. (I switched from pnpm because it needs admin rights to install here, and npm comes with Node.)
- `CLAUDE.md` with build/test commands and conventions; `.gitattributes` (`* text=auto eol=lf`) so Docker on Linux sees LF files.
- GitHub Actions: test on every push; build `web/` and deploy to Pages on `main`.
- **Done when:** `npm test` and `npm run dev` run on an empty app, and the Pages URL shows it.

### Phase 1 — Content
- Write the prompts (aim 7–10) — FG-specific, open-ended, with a wide spread of plausible answers. Bad prompt: "Who's the oldest?" (one answer). Good prompt: "Name something someone in the FG has broken."
- Define the content schema in `shared/` with zod: prompt text, time limit, multiplier, alias groups, overrides.
- **Done when:** content file validates and a test prints all prompts.

### Phase 2 — Design (Figma, pixel art)
Original art in the pixel genre, themed on the FG — not copies of Krillion's sprites, palette or layout.
- **Theme brief first:** see [THEME.md](THEME.md): an FG lore dig through 8 layers, each defined with the user before its art is made; plus the FG roster for avatars.
- **Pixel workflow in Figma:** fixed canvases (e.g. 32×32 avatars, 16×16 icons) with a 1 px layout grid, pixel snapping on, and a locked 16–24 color palette saved as Figma color styles. Claude can generate starting sprites as pixel grids through the Figma connector; you refine them by hand.
- **Assets:** one avatar per friend (plus a reaction pose), depth/progress tier markers, FG logo wordmark, UI frame pieces (buttons, panels, timer).
- **Type:** an open-license pixel font for headings, a readable font for answers.
- **Screens:** Join · Prompt + timer · Waiting/done · Host review · Reveal (per prompt) · Leaderboard, at phone and desktop widths.
- **Export:** PNG at 1×, scaled in CSS with `image-rendering: pixelated` (integer scales only, so pixels stay crisp).
- Can run in parallel with Phases 3–4.
- **Done when:** every friend has an avatar and every screen exists at both widths.

### Phase 3 — Scoring engine (the core)
- `normalize()`: case, whitespace, punctuation, articles, simple plurals.
- Alias resolution from content + host-review merges.
- Frequency count → points → overrides → per-player totals → ranking with ties.
- Fuzzy-match *suggestions* (Levenshtein / Jaro-Winkler) for the host review screen — suggestions only, never auto-merge (this is Krillion's autocorrect exploit).
- **Done when:** table-driven tests cover normalization, alias merging, overrides, blanks, ties, N=1 edge case.

### Phase 4 — Server + data
- SQLite schema: `players`, `answers(player_id, prompt_id, raw, served_at, answered_at)`, `merges`, `game_state`.
- Routes from the API sketch, zod-validated, with integration tests.
- **Done when:** a scripted fake game (12 bots) runs end-to-end through the API.

### Phase 5 — Player app
- Join → prompt loop with countdown → done screen. Resume on refresh. Phone-first layout from Figma.
- **Done when:** you can play all prompts on your phone against the local server.

### Phase 6 — Host console
- Submission tracker (who's finished), review queue (unmatched answers + fuzzy suggestions → merge / invalidate), lock button, results preview.
- **Done when:** you can clean up the bot game's messy answers and see scores update.

### Phase 7 — Reveal show
- Per prompt: distribution bars revealed common → rare, names attached, points animate in; depth meter descends.
- Final leaderboard with dramatic last-place-to-first reveal.
- Stretch: SSE sync to player devices.
- **Done when:** a full reveal runs smoothly screen-shared.

### Phase 8 — Deploy (homelab) + dry run
- Claude can drive this over SSH once the homelab is back (you add the key/host; Claude never handles passwords).
- Multi-stage `Dockerfile` → one image; `docker compose` on the homelab with SQLite on a bind-mounted volume.
- Reverse proxy (Caddy recommended: automatic HTTPS) in front; expose only 443 (+80 for the ACME challenge). Players need HTTPS — browsers restrict features on plain HTTP and the host secret travels in a header.
- A domain or subdomain pointed at the public IP makes TLS trivial. Alternative: Cloudflare Tunnel, which needs no open ports and hides your home IP.
- Isolate it: own VM/LXC or container network, non-root user in the container, nothing else on the box exposed. Basic rate limit on `/api/join` and `/api/answer`.
- Set host secret via env, back up the SQLite file before the night, tear down or firewall off after.
- Dry run with 2–3 friends who won't spoil prompts (or bots + yourself).
- **Done when:** real-device test from outside your network passes.

### Phase 9 — Game night
- Runbook: send link + deadline → monitor submissions → lock → review (budget 20–30 min) → reveal on call.

## Risks / open questions

- **Content is the real risk, not code.** Prompts that funnel everyone to one answer make dull scores. Test prompts on someone outside the FG.
- **Alias review is manual work** — 12 players × 8 prompts ≈ 100 answers. The review UI is worth polishing.
- **Game-night date** — sets how much stretch scope is realistic.
- Homelab exposure: domain vs. Cloudflare Tunnel (homelab is Linux + Docker, back later).
