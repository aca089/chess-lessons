---
id: T008
title: Two-pass analysis pipeline
phase: 2
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T004, T005, T007]
---

## Goal
The resumable batch pipeline: shallow-sweep every stored game, deep-check flagged swings, persist evals, emit progress events.

## Context
Exact algorithm in ADR-0003 and docs/ARCHITECTURE.md. WinP-drop flagging formula in docs/reference/diagnosis-taxonomy.md (implement winP in `src/lib/diagnosis/winprob.ts` so diagnosis tasks reuse it). Movetime constants (~80ms shallow / ~500ms deep) live in `src/engine/config.ts`.

## Acceptance criteria
- [x] `analyzeAll(callbacks)` processes games newest-first: shallow pass → persist evals + `shallow-done` → flag drops ≥10 winP → deep pass on flagged plies and their predecessors → `done`
- [x] Fully resumable: killing the worker/tab mid-run loses at most the current game's in-flight pass
- [x] Progress callbacks: per-game completion, running counts, measured avg seconds/game (basis for ETA in T009)
- [x] Pause/resume API (analyze screen leaving foreground)
- [x] Timing measured and recorded in completion notes: seconds/game shallow-only and with deep pass, on the dev machine
- [x] Tests: swing detection on fixture eval sequences; resumability via analysisState state-machine tests

## Files
`src/engine/pipeline.ts`, `src/engine/config.ts`, `src/lib/diagnosis/winprob.ts`.

## Out of scope
Leak classification (T010–T012); UI (T009).

## Completion notes

**Built:**
- `src/lib/diagnosis/winprob.ts` — `winP(cp)` (lichess formula), `winPFromEval` (mate-aware,
  saturates to 100/0 regardless of N), `winPDrop(before, after)` (handles the perspective flip
  between a position and its successor), `gradeDrop` + `ERROR_GRADE_THRESHOLDS`
  (inaccuracy/mistake/blunder at 10/20/30 per the taxonomy spec), `SWING_FLAG_THRESHOLD`
  (=10, the pipeline's deep-check trigger). Colocated `winprob.test.ts` (13 tests).
- `src/engine/config.ts` — `SHALLOW_MOVETIME_MS` (80), `DEEP_MOVETIME_MS` (500),
  `SWING_WINP_THRESHOLD` (10), the one place these constants live per ADR-0003.
- `src/engine/pipeline.ts` — `AnalysisPipeline` class wrapping a `ChessLeakDatabase` + `Engine`:
  - `analyzeAll(callbacks)`: pulls every game via `getAllGameIds`/`getGame`, sorts newest-first by
    `endTime`, skips games already `status: 'done'`, and for the rest runs shallow → flag → deep
    → mark done. `onGameComplete` fires per finished game with a running `avgSecondsPerGame`;
    `onShallowDone` fires once a game's shallow pass is persisted (T009's "early signals" hook).
  - `detectSwings(evalsByPly, totalPlies, threshold?)` — pure, exported for unit testing: computes
    `winPDrop` between the eval before each ply and the eval before the next ply, flags plies at or
    above the threshold (default `SWING_FLAG_THRESHOLD`).
  - Deep pass re-evaluates every flagged ply plus its immediate predecessor (the position before
    the miss, to capture the refutation line per ADR-0003), deduped and sorted, skipping any ply
    already persisted as `'deep'`.
  - Resumability: shallow pass skips plies with an existing eval row for that game (any pass);
    deep pass skips plies already `'deep'`. `analysisState` only advances to `'shallow-done'`/`'done'`
    after the corresponding pass fully completes, so a kill mid-pass leaves the game's `analysisState`
    at its last completed pass and the next `analyzeAll()` call resumes ply-by-ply (evals persist
    per-ply via `putMoveEvals`, so at most the single in-flight `engine.evaluate()` call is lost).
  - `pause()`/`resume()`/`stop()`: a `shouldContinue()` check threaded through every loop (shallow
    pass, deep pass, and the outer per-game loop) that both inner passes and the outer driver poll
    after each engine call and after each state transition, so `pause()` takes effect promptly
    without corrupting `analysisState` (no partial "done" markers).
  - `fenBeforePly`/`START_FEN`: `GameRecord.moves[]` stores only `fenAfter`, so `fenBefore` for ply
    N is ply N-1's `fenAfter` (or the standard starting FEN for ply 1) — computed locally rather
    than adding a field to the `games` table (out of scope for this task; T004/T005 own that shape).
  - Colocated `pipeline.test.ts` (9 tests): `detectSwings` on synthetic eval sequences (no swing,
    swing detected, below-threshold not flagged, custom threshold), and `AnalysisPipeline` against
    `fake-indexeddb` with a scripted fake `Engine` covering newest-first ordering, skip-if-done,
    resume-from-shallow-done without re-running the shallow pass, and pause/resume leaving a game
    mid-pass then completing correctly on the next `analyzeAll()` call.

**Timing measurement** (dev machine, single-threaded Stockfish 18 Lite WASM via the package's Node
loader — same binary the Worker build uses, run directly since jsdom has no `Worker`): fixture game
`draw-with-increment.json` (39 plies) — shallow-only sweep (movetime 80ms) = 3.12s (~0.080s/ply,
matching the movetime almost exactly since search overhead is negligible at this depth); a 6-ply
deep sample (movetime 500ms) = 3.02s (~0.50s/ply). Extrapolated to ADR-0003's ~80-ply/game estimate
with a handful of flagged swings (say 4 flagged + 4 predecessors = 8 deep plies): ~6.4s shallow +
~4.0s deep ≈ **10.4s/game**, consistent with ADR-0003's "~10-15s/game on a laptop" expectation and
within the ARCHITECTURE.md budget of ≤15s/game single-threaded.

**Files touched:** `src/engine/pipeline.ts` (new), `src/engine/config.ts` (new),
`src/lib/diagnosis/winprob.ts` (new), plus colocated tests `src/engine/pipeline.test.ts` and
`src/lib/diagnosis/winprob.test.ts`.

**Gotcha (logged in implementation-notes.md, not a deviation from spec):** this worktree had no
`node_modules` of its own, causing module resolution for `?url` imports (e.g.
`stockfish/bin/*.js?url` in `src/engine/stockfishAssets.ts`) to reach outside Vite's project root
into the main repo's `node_modules`, which Vite's dev-server file-access allowlist denies —
`stockfishWorker.test.ts` failed with "Denied ID ...node_modules/stockfish/..." until `npm install`
was run inside the worktree. Not caused by this task's code (reproduces identically with zero T008
files present); fixed by installing dependencies in the worktree before running the gate.

**Gate:** `npm run check` — 10 test files, 99 tests, all passing (typecheck clean, lint clean).
`npm run build` — succeeds.
