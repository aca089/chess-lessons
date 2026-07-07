# Architecture

System design and module boundaries. Change this file only via an ADR.

## Shape

Fully client-side single-page app (ADR-0001). Static hosting with COOP/COEP headers (for multi-threaded WASM). All data lives in the browser (IndexedDB). Losing the data is acceptable — everything is recomputable from the public API.

```
Chess.com public API ──fetch──▶ ingest ──▶ IndexedDB (games)
                                              │
                                    engine worker (Stockfish WASM)
                                    two-pass analysis
                                              │
                                              ▼
                                    IndexedDB (moveEvals)
                                              │
                                    diagnosis (pure functions)
                                              │
                                              ▼
                            leaks + drill cards ──▶ report UI / drill UI
```

## Stack (ADR-0002)

Vite + React 18 + TypeScript (strict) · Tailwind CSS · Zustand (app state) · Dexie (IndexedDB) · chess.js (move legality, PGN, FEN) · react-chessboard (board rendering) · Stockfish WASM via npm (`stockfish` package, single-thread fallback + multi-thread when crossOriginIsolated) · Vitest + Testing Library.

## Directory layout

```
src/
├── app/            # shell: routing, layout, providers, global styles
├── features/       # UI, one folder per screen: onboard/, analyze/, report/, drills/
├── lib/            # pure logic, NO React imports
│   ├── chesscom/   # API client: archives, monthly games, serial fetch queue
│   ├── pgn/        # PGN → normalized Game (moves, %clk clocks, metadata)
│   ├── db/         # Dexie schema + typed accessors
│   ├── diagnosis/  # feature extraction, motif classifier, leak aggregation
│   └── drills/     # drill generation, spaced-repetition scheduler
├── engine/         # Stockfish worker wrapper + analysis pipeline, NO React imports
└── test/           # shared fixtures (sample PGNs, positions)
```

The `lib`/`engine` vs `features` boundary is load-bearing: it is what lets logic tasks and UI tasks run in parallel and keeps everything below `features/` unit-testable without a DOM.

## Data model (Dexie tables)

Tables split into player-agnostic (keyed by game identity, shared across profiles) and player-scoped (carry a `username` key). See ADR-0006.

- `games` — key `id` (chess.com uuid). Normalized game: players, ratings, result, termination, ECO, timeControl, endTime, plus `moves[]` of `{ san, fenAfter, clockSecs }`. Immutable once written. Player-agnostic.
- `moveEvals` — key `[gameId+ply]`. `{ gameId, ply, pass: 'shallow'|'deep', cp, mate?, bestLine[], depth }`. Immutable per (gameId, ply, pass); deep overwrites shallow for the same ply.
- `analysisState` — key `gameId`. `{ status: 'pending'|'shallow-done'|'done', updatedAt }`. Makes the pipeline resumable.
- `leaks` — derived, player-scoped. `{ username, leakType, events[], gamesAffected, eloCost, confidence, computedAt }`.
- `drillCards` — player-scoped. `{ id, username, fen, sideToMove, solutionLine[], userMove, gameId, playedAt, srs: { interval, ease, dueAt, reps, retired? }, refutation?, source?: 'library', theme? }`. `source`/`theme` (T039) tag curated practice cards from `src/lib/drills/library/` (never a source game — `gameId`/`userMove` are empty strings); undefined `source` means game-sourced, the original shape.
- `profiles` — key `username`. `{ username, rating, lastSyncAt, settings }`.
- `meta` — singleton `{ activeUsername }` selecting the current profile; switching profiles never deletes another profile's data.

**Invariant: `games` and `moveEvals` are the expensive source of truth; `leaks` and report data are cheap derived views that must be recomputable from scratch at any time.** Diagnosis logic changes never require re-running the engine.

## Multi-user and scale model (ADR-0006)

There is no server, so there is no scaling problem: each user's browser is their own backend (compute + storage), the host serves static files at CDN scale, and Chess.com API traffic originates from each user's own IP under the per-client serial queue. The two COOP/COEP headers are a performance enhancement (multi-threaded WASM), never a functional requirement — the app must work single-threaded on hosts that cannot set headers. The one forbidden move is introducing server-side per-user state without a superseding ADR.

## Analysis pipeline (ADR-0003)

Runs in a Web Worker; UI thread never blocks.

1. Order games newest-first.
2. Shallow pass: evaluate every position at fixed movetime (~80ms). Persist evals per game as completed; mark `shallow-done`.
3. Swing detection: compute win-probability drop per move (formula in taxonomy spec); flag moves with ≥10 point drops.
4. Deep pass: re-evaluate flagged positions and their predecessors (~500ms each) to confirm the error and capture the refutation line. Mark `done`.
5. Diagnosis recomputes leaks incrementally after each finished game — this powers "early signals" in the analyze UI.

Budgets: ≤15s/game on a mid-range laptop single-threaded; report unlock at 25 analyzed games; incremental sync of 10 new games ≤90s.

## Engine worker contract

`src/engine/` exposes a promise-based API to the app: `evaluate(fen, opts) → { cp, mate?, bestLine, depth }` plus a pipeline controller `analyzeGames(gameIds, callbacks)` with progress events. UCI plumbing stays inside the worker; nothing outside `src/engine/` speaks UCI.

## Error handling stance

Chess.com API failures: retry with backoff, then surface a human-readable state — never a blank screen. Malformed PGNs: skip the game, count it, log it; never abort the batch. Engine crashes: restart worker, resume from `analysisState`.
