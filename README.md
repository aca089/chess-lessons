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

## Status

Scaffold complete ([T001](tasks/T001-project-scaffold.md)). See [tasks/TASKS.md](tasks/TASKS.md) for board status.
