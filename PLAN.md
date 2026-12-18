# FGrillion — Build Plan

A one-night, FG-only rare-answer trivia game. Everyone answers FG prompts on their own device ahead of (or at the start of) the night; answers are scored by how rare they are among the group, plus hand-tuned values from the host; scores are revealed together at the end as a show.

## Decisions so far

| Decision | Choice | Why |
|---|---|---|
| Play setup | Remote, own devices | Friends join from anywhere via a link |
| Scoring source | Group frequencies (from everyone's submissions) + host overrides | Real data drives most points; host adds inside-joke bonuses / corrections |
| Group size | 9–15 | Big enough that frequency scoring is meaningful |
| Stack | TypeScript + React (Vite), small Node server, SQLite | Industry-transferable; one deployable unit |
| Design | Figma (vector, no pixel art) | Shapes + components beat hand-drawn sprites |
| Hosting | Own homelab, public IP, Docker + reverse proxy | Free, full control, SQLite persistence is just a local file |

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
content/  prompts.ts — prompts, aliases, overrides (the "hardcoded" part)
```

- One deploy: server serves the built web app + JSON API, packaged as one Docker image and run on the homelab (see Phase 8).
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

### Phase 0 — Tooling
- pnpm workspaces (`web`, `server`, `shared`), TypeScript strict, ESLint + Prettier, Vitest.
- `CLAUDE.md` with build/test commands and conventions.
- **Done when:** `pnpm test` and `pnpm dev` run on an empty app.

### Phase 1 — Content
- Write the prompts (aim 7–10) — FG-specific, open-ended, with a wide spread of plausible answers. Bad prompt: "Who's the oldest?" (one answer). Good prompt: "Name something someone in the FG has broken."
- Define the content schema in `shared/` with zod: prompt text, time limit, multiplier, alias groups, overrides.
- **Done when:** content file validates and a test prints all prompts.

### Phase 2 — Design (Figma)
- Style tile: palette (deep-sea gradient by depth), type, button/input components.
- Screens: Join · Prompt + timer · Waiting/done · Host review · Reveal (per prompt) · Leaderboard.
- Assets: vector creatures/icons for depth tiers, FG logo. Export SVGs into `web/src/assets`.
- Can be done in parallel with Phases 3–4.
- **Done when:** every screen exists in Figma at phone width and desktop width.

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
- **Host plays too?** If you author overrides, you know the scoring. Options: you don't play, or you play first before writing overrides.
- **Game-night date** — sets how much stretch scope is realistic.
- Homelab exposure: domain vs. Cloudflare Tunnel; what hypervisor/container setup the lab runs.
