---
id: T007
title: Stockfish WASM engine worker
phase: 2
status: in-progress
owner: "implementer/sonnet/2026-07-04"
depends_on: [T001]
---

## Goal
A promise-based engine API backed by Stockfish WASM in a Web Worker; nothing outside `src/engine/` ever speaks UCI.

## Context
ADR-0003. Use the `stockfish` npm package. Multi-thread build when `crossOriginIsolated`, single-thread fallback otherwise (detect and expose which). Engine contract in docs/ARCHITECTURE.md: `evaluate(fen, { movetimeMs | depth }) → { cp, mate?, bestLine, depth }`. Scores must be normalized to the side-to-move perspective — document and test this explicitly, it is the classic bug.

## Acceptance criteria
- [ ] Worker boots Stockfish, handshakes UCI, exposes `evaluate()`; concurrent callers are queued
- [ ] cp/mate parsing from `info` lines; bestLine as SAN array (convert from UCI using chess.js)
- [ ] Crash/timeout recovery: worker restarts and pending call rejects with a typed error
- [ ] `dispose()` cleanly terminates; no leaked workers on hot reload
- [ ] Tests: UCI line parsing unit-tested with recorded engine output fixtures; an integration smoke test that runs the real WASM on the start position (skippable in CI if too slow)

## Files
`src/engine/**` (worker, protocol parsing, public API).

## Out of scope
Batch pipeline (T008); any UI.
