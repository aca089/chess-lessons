# Chess Leak Finder

A mobile-responsive web app that answers one question for a Chess.com Rapid player:

> Based on how I actually play, what is preventing me from getting better, and what should I do next?

Enter a Chess.com username (no signup), the app fetches your Rapid games, analyzes them in the browser with Stockfish WASM, diagnoses your recurring weaknesses ("leaks"), and generates drills from your own mistakes. Fully client-side for the MVP — no backend, no accounts.

## Documentation map

| Doc | What it holds |
|---|---|
| [AGENTS.md](AGENTS.md) | Canonical guide for coding agents — workflow, conventions, guardrails |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Problem statement, product thesis, UX flow |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, module map, data model, invariants |
| [docs/PLAN.md](docs/PLAN.md) | Implementation phases, milestones, parallelization |
| [docs/deployment.md](docs/deployment.md) | Hosting requirements, Netlify (primary) + alternative host recipes |
| [docs/decisions/](docs/decisions/) | Architecture decision records (ADRs) |
| [docs/reference/](docs/reference/) | Chess.com API facts, diagnosis taxonomy spec |
| [tasks/](tasks/) | Individual task files + status board |
| [implementation-notes.md](implementation-notes.md) | Running deviations log + cross-agent gotchas |
| [docs/reviews/](docs/reviews/) | Milestone review reports (created by the review gate) |

## Commands

```
npm install     # install dependencies
npm run dev     # Vite dev server
npm run build   # production build (tsc -b && vite build)
npm run check   # typecheck + lint + test — the definition-of-done gate
npm test        # vitest in watch mode
```

## If an agent run goes off the rails

Human runbook for runaway/confused agent sessions (duplicate spawns, agents fighting each other, unexplained churn):

1. **Stop the burn.** Stop the misbehaving session(s) in the sidebar (Esc / stop button — subagents die with their parent). Pause the `chess-board-watchdog` scheduled task so it doesn't re-dispatch within the hour. Nothing else in this project runs on its own; after these two steps, token usage is zero.
2. **Don't interrogate the broken session.** A derailed context produces expensive, unreliable self-diagnosis. Kill first.
3. **Post-mortem in a fresh planning session** (Fable/Opus): describe when it happened and what looked wrong. The session can reconstruct the rest from `git log`/`git status`, task frontmatter claims, `implementation-notes.md`, and past session transcripts.
4. **Damage check is one command:** `git status` — the claim protocol keeps `main` clean, so damage is limited to untracked debris and wasted tokens. Resume with `/goal` (or resume the watchdog) once the cause is fixed and logged.

Precedent: the T001 incident post-mortem in [implementation-notes.md](implementation-notes.md) (Gotchas section).

## Deployment

Primary host: **Netlify** (product owner's choice). Config lives in [`netlify.toml`](netlify.toml)
and [`public/_headers`](public/_headers); full requirements and alternative-host recipes
(Cloudflare Pages, Vercel, GitHub Pages) are in [docs/deployment.md](docs/deployment.md).

**Live URL:** not yet deployed — deploying requires a Netlify account/login, which is a manual,
credentialed step outside this repo's automation. See [docs/deployment.md](docs/deployment.md#one-time-setup-manual--requires-a-netlify-account)
for the exact steps to finish the deploy.

## Status

Scaffold complete ([T001](tasks/T001-project-scaffold.md)). See [tasks/TASKS.md](tasks/TASKS.md) for board status.
