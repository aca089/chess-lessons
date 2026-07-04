# ADR-0003: Stockfish WASM with two-pass analysis

- Status: accepted
- Date: 2026-07-04
- Author: Atul + Fable 5 (planning)

## Context

A Rapid game has ~80 positions. Evaluating all of them deeply in a browser is too slow (hours for a 100-game backfill on a phone). But diagnosis at the 600–2000 level does not need deep evals everywhere — it needs cheap detection of eval swings plus trustworthy confirmation and refutation lines at the swing points.

## Decision

Two-pass pipeline in a Web Worker: (1) shallow sweep of every position at fixed movetime ~80ms; (2) deep re-evaluation (~500ms, higher depth) only of positions flagged by win-probability drops ≥10, including the position before the error to capture the best line the player missed. Evals persist to IndexedDB per game as completed; the pipeline is resumable from `analysisState` after tab close or worker crash. Games are processed newest-first so early signals reflect current play.

## Consequences

~10–15s/game on a laptop, one-time cost, incremental afterwards. Motif classification (taxonomy leak 4) may only use deep-pass lines — shallow lines are too noisy for claims shown to the user. Movetime values are tunable constants in one config module, not scattered literals.
