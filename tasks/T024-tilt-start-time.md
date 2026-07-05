---
id: T024
title: Tilt window from game start time, not end time
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T021]
---

## Goal
Make leak #8's "games started < 10 min after a loss" test use the game's start time, so tilt detection can actually fire in rapid.

## Context
M1 review major M2 (docs/reviews/M1-review-2026-07-05.md). `buildGameErrorRecord` (`src/lib/diagnosis/events.ts:250-253`) compares the current game's **endTime** with the previous loss's endTime, so the whole game plus the gap must fit inside 10 minutes — near-impossible for 10-minute rapid games. The real M1 run found 0 tilt pairs in 45 games from an active player. Chess.com provides only `end_time`; derive start time as `endTime − elapsed`, where elapsed is reconstructible from the parsed move clocks (base − final clock per side, plus increments) — the PGN `StartTime` header is an alternative if the parser exposes it. Depends on T021 because both tasks edit `events.ts` and correct clock semantics are a prerequisite for a clock-derived duration.

## Acceptance criteria
- [x] Game start time derived (document the method and its precision) and used for the tilt window test
- [x] Unit test: a 15-minute game beginning 2 minutes after a loss **is** flagged; one beginning 15 minutes after **is not**
- [x] Existing tilt boundary tests updated with hand-computed expectations
- [x] `npm run check` green

## Files
`src/lib/diagnosis/events.ts`, `src/lib/diagnosis/events.test.ts` (plus `src/lib/pgn/**` only if start-time derivation lands in the parser)

## Out of scope
Tilt's baseline-multiplier logic in `leaks.ts` (correct as implemented).

## Completion notes

Added `estimateGameStartTime(game)` to `src/lib/diagnosis/events.ts`: `startTime = endTime -
sum(move.timeSpentSecs for all moves, both sides)`. Rationale: the clock only runs on the side to
move, so summing every parsed move's `timeSpentSecs` (already per-side-correct after T021)
reconstructs total elapsed wall-clock game duration without needing a new field or a PGN
`StartTime` header (chess.com's PGNs don't reliably carry one in the fixtures seen so far, so the
move-clock reconstruction is the more portable of the two methods the task context offered).
Precision/bias documented in the function's doc comment: it ignores server-side lag between moves
(time the clock isn't visibly running), so it slightly under-estimates elapsed time and therefore
over-estimates start time — the conservative direction for a "started soon after a loss" test (it
biases toward *not* flagging tilt on borderline cases, never manufactures a false tilt flag from
this bias alone). Precision is bounded by the existing 0.1s clock-comment resolution.

`buildGameErrorRecord` now compares the derived `startTime` (not `game.endTime`) against
`previousLoss.endTime` for the tilt window test; the `<10min` and `>=0` guards are unchanged.

Files touched: `src/lib/diagnosis/events.ts` (new `estimateGameStartTime` export, updated
`buildGameErrorRecord`), `src/lib/diagnosis/events.test.ts` (new `estimateGameStartTime` describe
block; rewrote the three existing `buildGameErrorRecord` tilt tests with hand-computed
start-time-derived expectations — the old fixtures used `endTime` as a bare proxy for "game
started," which the fix itself invalidates; added the two AC-mandated tests: a 15-minute game
(900s of summed think time) starting 2 minutes after a loss is flagged, one starting 15 minutes
after is not — both split the 900s across two single-side moves to keep `makeGame`'s existing
helper shape).

No changes needed in `src/lib/pgn/**` — start-time derivation lives entirely in the diagnosis
layer from data the parser already exposes (`endTime`, `moves[].timeSpentSecs`), so the parser
itself is untouched.

Gate: `npm run check` green — 299 tests passed (24 files, up from 291/23 before this task's node
env note below), typecheck clean, lint clean. `npm run build` also green.

Gotcha (not a deviation, matches a documented pattern): this worktree had no local
`node_modules` (0 entries) when I started — same cause as the T006/T008 gotchas in
`implementation-notes.md` (a fresh worktree doesn't inherit the main checkout's install). Ran
`npm install` in the worktree before gating; not re-logging since it's already documented.
