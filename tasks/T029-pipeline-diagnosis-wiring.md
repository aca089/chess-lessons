---
id: T029
title: Shipped pipeline→diagnosis wiring (complete GameLeakInput + final-position eval)
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Make the shipped app able to produce the leak report: a tested `src/lib` module that turns persisted games + evals into fully-populated `GameLeakInput[]` and calls `computeLeaksAndPersist`, plus the missing post-final-move eval in the shallow pass.

## Context
M1 re-review finding N2 (docs/reviews/M1-re-review-2026-07-05.md). No non-test code calls `buildGameErrorRecord`/`computeLeaks`/`computeLeaksAndPersist` — the only wiring that has ever run was T027's deleted scratch script. Every ADR-0007 signal field on `GameLeakInput` (`winPAtPly20`, `winPAtEndgameEntry`, `endgameEntryMaterialSignature`, `winPAtPeakSustained`) plus `lostOnTime`/`winPBeforeTimeout`/`eco`/`baseSecs` is optional and computed nowhere in `src/`, so a naive T013 wiring would silently reproduce the "Elo cost 0" absurdity (M1 review M3) with no compile error. Additionally, `src/engine/pipeline.ts:68-85` evaluates only `fenBeforePly` for plies 1..N, so the position after each game's final move is never evaluated in the shipped pipeline (first review minor 2) — T027's script added that eval itself, meaning the validation ran on input the product cannot currently produce. T013 (report screen) should consume this module rather than wiring diagnosis itself; coordinate if T013 is dispatched concurrently.

## Acceptance criteria
- [x] A `src/lib` (or `src/engine`) module — no React imports — that, given a username, loads persisted games/evals and produces `GameLeakInput[]` with **every** field populated where derivable: events via `buildGameErrorRecord` (with the previous-loss tilt context from the time-ordered game list), `eco`, `baseSecs`, `lostOnTime`/`winPBeforeTimeout`, `winPAtPly20`, `winPAtEndgameEntry` + `endgameEntryMaterialSignature`, `winPAtPeakSustained` — using deep-over-shallow eval preference and the player's own perspective (document each derivation; T027's completion notes describe the working approach)
- [x] The module calls `computeLeaksAndPersist` and is the single seam T013 consumes
- [x] Shallow pass evaluates the position after each game's final move (one extra eval per game), so the last move is gradable and `detectSwings` can flag it; resume logic still works
- [x] Colocated unit tests: signal derivation hand-verified on fixture games (including a game whose winP fields must be `undefined` because evals are missing — conservative exclusion preserved), and a test proving leaks #5/#6/#7 receive non-zero pointsLost through the full wiring when the underlying signals warrant it
- [x] `npm run check` green

## Files
`src/lib/diagnosis/wire.ts` (new, or a better-named sibling) + colocated test, `src/engine/pipeline.ts`, `src/engine/pipeline.test.ts`

## Out of scope
Report UI (T013); leak formulas (T028 owns the leak-#2 fix); re-running the real-data validation (fold into M2 review or a fresh validation task if desired).

## Completion notes

**Built:** `src/lib/diagnosis/wire.ts` (new module, exported from `src/lib/diagnosis/index.ts`) plus
`src/lib/diagnosis/wire.test.ts` (13 tests). Also fixed `src/engine/pipeline.ts`'s shallow pass to
evaluate one extra position per game (after the final move, stored at ply `moves.length + 1`), and
updated `src/engine/pipeline.test.ts` for the new eval count.

**`wire.ts` contract:**
- `buildGameLeakInput(record, username, evals, previousLoss?) -> GameLeakInput` — builds one game's
  complete input, exported for direct unit testing of signal derivation.
- `buildGameLeakInputsForUser(db, username) -> GameLeakInput[]` — loads every persisted game the
  user played (skips games they didn't play or that have zero persisted evals — conservative, since
  a zero-eval game can't contribute events and would otherwise appear as an all-undefined row),
  orders oldest-first, and threads `previousLoss` tilt context forward exactly as
  `buildGameErrorRecord`'s own doc comment expects a caller to.
- `computeLeaksForUser(db, username, playerRating, now?) -> RankedLeaks` — the single seam T013
  should consume: builds the inputs then calls `computeLeaksAndPersist`.

**Signal derivations** (each documented inline in `wire.ts`):
- `eco`/`baseSecs`: read directly off the persisted `GameRecord` (`timeControl` string is
  reparsed via `pgn/clock.ts`'s `parseTimeControl`, same parser the import path uses).
- The DB's `GameRecord.moves` shape drops `ply`/`timeSpentSecs` (by design — `toGameRecord` in
  `src/lib/import.ts` never persists them). `toEventGameMoves` reconstructs a `pgn.Game`-shaped
  move list from the persisted `clockSecs` using the exact same per-side-independent think-time
  formula `pgn/index.ts` uses (T021/M1-review-B1: each side's clock only depends on that side's own
  prior clock, never the opponent's) so `buildGameErrorRecord` gets input identical in shape to what
  the parser would have produced directly.
- `lostOnTime`/`winPBeforeTimeout`, `winPAtPly20`, `winPAtEndgameEntry`+
  `endgameEntryMaterialSignature`: all three read the eval stored at a specific ply (last-evaluated
  ply for timeout; ply 20 onward for the opening signal; first endgame-tagged ply for the endgame
  signal) and convert it to the *player's own* winP via a new `winPForPlayerAtPly` helper — flipping
  `100 - x` when the position's side-to-move at that ply isn't the player. This matters because the
  taxonomy phrases these as per-*position* signals ("avg winP at ply 20", "endgame entered with
  winP >= 60"), not per-move-of-the-player signals; reading the eval only on the player's own move
  plies would silently skip half of all candidate plies (an off-by-parity bug caught by the unit
  tests during implementation — see the first test-writing pass, which asserted the wrong parity and
  had to be corrected). All three fall back to `undefined` (conservative exclusion) if the game is
  too short or no eval exists in the relevant range, per `GameLeakInput`'s own doc comments and the
  taxonomy's "games missing this signal are conservatively excluded" pattern already established by
  T025.
- `winPAtPeakSustained`: only computed when `errors.reachedWinning` is true; walks the player's own
  moves exactly like `events.ts`'s `reachedWinning` (deliberately duplicated logic, not refactored
  into a shared function, so it can independently confirm *whether* the streak happened while also
  capturing *what winP it happened at* — the two must always agree on the boolean).
- Deep-over-shallow eval preference: `bestEvalForPly` (a local copy of the same logic in
  `events.ts`/`pipeline.ts`) checks for a `pass: 'deep'` row before falling back to whichever row
  came first.

**Pipeline fix:** `runShallowPass` now iterates `game.moves.length + 1` slots instead of
`game.moves.length`, writing the extra post-final-move eval at ply `N+1` using the same
`fenBeforePly` helper (which already treats ply N as "fenAfter of the (N-1)th move", so passing
`i = game.moves.length` naturally yields the final position). `detectSwings`/`runDeepPass` needed no
changes — `detectSwings` already looks up `ply+1` for every ply up to `totalPlies` (still
`game.moves.length`), so the last move's swing can now actually be detected; `runDeepPass`'s
`ply > game.moves.length` bound correctly still excludes the N+1 slot from ever being deepened
(it's a terminal position eval, not a move that was played "at" that ply).

**Testing gotcha for the next agent:** building multi-eval fixtures for the same
`(gameId, ply)` key across multiple `push()` calls into a flat array works fine for in-memory Map
grouping in `wire.ts`'s own logic, but **breaks silently** if you pass overlapping `(gameId, ply)`
pairs to `putMoveEvals` in a test — Dexie's `.put()` is a real overwrite by primary key, so the
second row for the same key clobbers the first in the DB (unlike appending into an in-memory
array). Caught this via a failing `conversion-failure` assertion where an off-by-one loop start
(`i + 3` instead of `i + 4`) silently overwrote a hand-crafted mate-score eval with a `cp: 0` row.

**Files touched:** `src/lib/diagnosis/wire.ts` (new), `src/lib/diagnosis/wire.test.ts` (new),
`src/lib/diagnosis/index.ts` (added `export * from './wire'`), `src/engine/pipeline.ts` (shallow
pass extra eval), `src/engine/pipeline.test.ts` (updated eval-count expectations for the extra
eval).

**Gate:** `npm run check` — 331 tests across 25 files, typecheck clean, lint clean. `npm run build`
green.

**For T013:** consume `computeLeaksForUser(db, username, playerRating)` — it is the complete,
tested seam from persisted games/evals to a ranked+collecting leak report; no further diagnosis
wiring should be needed in the report screen itself.
