---
id: T021
title: Fix per-side clock semantics (timeSpentSecs, clockBefore)
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Make every clock-derived feature use the mover's own clock: fix `timeSpentSecs` in the PGN parser and `clockBefore` in event extraction, with hand-verified fixture expectations.

## Context
M1 review blockers B1/B2 (docs/reviews/M1-review-2026-07-05.md). `src/lib/pgn/index.ts:52-71` carries one `prevClockSecs` across both players, so ply N's think time is (opponent's clock after N−1) − (mover's clock after N) — verified against `src/test/fixtures/win-no-increment.json`: black's first move took 54.9s but records 38.3s; white's second move took 0.1s but computes −38.2s → clamped to 0. `src/lib/diagnosis/events.ts:143-146` reads `moves[ply-2].clockSecs` (the opponent's move) as the player's `clockBefore`. Both feed taxonomy leaks #1 and #2, including the M1 report's top-ranked leak. The correct references are the same side's previous move: `moves[ply-3]` for the mover's prior clock, `baseSecs` for each side's first move.

## Acceptance criteria
- [ ] `timeSpentSecs` for ply N = (mover's clock after ply N−2, or `baseSecs` for that side's first move) − (clock after ply N) + increment, clamped ≥ 0
- [ ] `clockBefore` in `extractErrorEvents` = the mover's own clock before the move (same per-side rule), not the opponent's
- [ ] Test expectations recomputed **by hand from the raw %clk values in the fixtures** (show the arithmetic in comments), replacing the implementation-derived values at `src/lib/pgn/index.test.ts:48-51` and `src/lib/diagnosis/events.test.ts:342`
- [ ] A regression test using a game where the two clocks diverge sharply (one side far ahead on time) proving no clamping-to-zero artifacts for slow moves
- [ ] `npm run check` green

## Files
`src/lib/pgn/index.ts`, `src/lib/pgn/clock.ts`, `src/lib/pgn/index.test.ts`, `src/lib/pgn/clock.test.ts`, `src/lib/diagnosis/events.ts`, `src/lib/diagnosis/events.test.ts`

## Out of scope
Leak detection rules (T022/T023); tilt start time (T024) — but note T024 edits `events.ts` after this task, coordinate via depends_on.
