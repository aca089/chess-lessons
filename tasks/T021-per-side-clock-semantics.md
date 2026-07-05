---
id: T021
title: Fix per-side clock semantics (timeSpentSecs, clockBefore)
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Make every clock-derived feature use the mover's own clock: fix `timeSpentSecs` in the PGN parser and `clockBefore` in event extraction, with hand-verified fixture expectations.

## Context
M1 review blockers B1/B2 (docs/reviews/M1-review-2026-07-05.md). `src/lib/pgn/index.ts:52-71` carries one `prevClockSecs` across both players, so ply N's think time is (opponent's clock after N−1) − (mover's clock after N) — verified against `src/test/fixtures/win-no-increment.json`: black's first move took 54.9s but records 38.3s; white's second move took 0.1s but computes −38.2s → clamped to 0. `src/lib/diagnosis/events.ts:143-146` reads `moves[ply-2].clockSecs` (the opponent's move) as the player's `clockBefore`. Both feed taxonomy leaks #1 and #2, including the M1 report's top-ranked leak. The correct references are the same side's previous move: `moves[ply-3]` for the mover's prior clock, `baseSecs` for each side's first move.

## Acceptance criteria
- [x] `timeSpentSecs` for ply N = (mover's clock after ply N−2, or `baseSecs` for that side's first move) − (clock after ply N) + increment, clamped ≥ 0
- [x] `clockBefore` in `extractErrorEvents` = the mover's own clock before the move (same per-side rule), not the opponent's
- [x] Test expectations recomputed **by hand from the raw %clk values in the fixtures** (show the arithmetic in comments), replacing the implementation-derived values at `src/lib/pgn/index.test.ts:48-51` and `src/lib/diagnosis/events.test.ts:342`
- [x] A regression test using a game where the two clocks diverge sharply (one side far ahead on time) proving no clamping-to-zero artifacts for slow moves
- [x] `npm run check` green

## Files
`src/lib/pgn/index.ts`, `src/lib/pgn/clock.ts`, `src/lib/pgn/index.test.ts`, `src/lib/pgn/clock.test.ts`, `src/lib/diagnosis/events.ts`, `src/lib/diagnosis/events.test.ts`

## Out of scope
Leak detection rules (T022/T023); tilt start time (T024) — but note T024 edits `events.ts` after this task, coordinate via depends_on.

## Completion notes

**Built:**
- `src/lib/pgn/index.ts`: replaced the single `prevClockSecs` carried across both
  players with two independent trackers, `prevWhiteClockSecs`/`prevBlackClockSecs`,
  each initialized to `timeControl.baseSecs` and updated only for its own side.
  `timeSpentSecs` for ply N now reads the mover's own previous clock (same side,
  two plies back, or base time for that side's first move).
- `src/lib/diagnosis/events.ts`: `prevClockSecs(moves, ply, baseSecs)` now reads
  `moves[ply - 3]` (the mover's own prior move, two plies back) instead of
  `moves[ply - 2]` (the opponent's move). Doc comment expanded to call out the
  off-by-one-side bug explicitly so it isn't reintroduced.
- `src/lib/pgn/index.test.ts`: replaced the implementation-derived expectations
  (16.6 / 38.3) with hand-computed per-side values from the raw `%clk` fields in
  `win-no-increment.json` (ply1 W 16.6s, ply2 B 54.9s — own base clock, not
  White's 583.4 — ply3 W 0.1s, ply4 B 0.2s), arithmetic shown in comments. Added
  a new regression test using the sharply time-divergent stretch of
  `draw-with-increment.json` (ply27 White 587.1→569.6s = 19.5s spent; ply28 Black
  499.7→378.3s = 123.4s spent) proving the old cross-side subtraction would have
  clamped White's genuinely-19.5s move to 0 (`max(0, 499.7 - 569.6 + 2) = 0`) but
  the fix produces the correct non-zero value.
- `src/lib/diagnosis/events.test.ts`: fixed the ply-9 `clockBefore` assertion to
  reference `game.moves[6]` (ply 7, White's own prior move, 583.1s) instead of
  `game.moves[7]` (ply 8, Black's move — the old buggy opponent-clock read), with
  the hand-computed value asserted directly (583.1) as well as by reference.

**Files touched:** `src/lib/pgn/index.ts`, `src/lib/pgn/index.test.ts`,
`src/lib/diagnosis/events.ts`, `src/lib/diagnosis/events.test.ts`.
(`src/lib/pgn/clock.ts` and `clock.test.ts` needed no changes — `computeTimeSpent`
itself was always correct; the bug was entirely in which two clock readings were
passed to it.)

**Gate:** `npm run check` green — typecheck clean, lint clean, 284 tests passed
across 24 files (up from 283 pre-fix; +1 new regression test net, plus 3 expanded
assertions in the existing per-side test). `npm run build` also green.

**Gotchas for next agent:** none beyond what's already in `implementation-notes.md`
(worktree needs its own `npm install`). T024 (tilt start time) also touches
`events.ts` — rebase/merge carefully since this task changed the `prevClockSecs`
helper's doc comment and body in that file.
