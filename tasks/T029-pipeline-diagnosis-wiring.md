---
id: T029
title: Shipped pipeline→diagnosis wiring (complete GameLeakInput + final-position eval)
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Make the shipped app able to produce the leak report: a tested `src/lib` module that turns persisted games + evals into fully-populated `GameLeakInput[]` and calls `computeLeaksAndPersist`, plus the missing post-final-move eval in the shallow pass.

## Context
M1 re-review finding N2 (docs/reviews/M1-re-review-2026-07-05.md). No non-test code calls `buildGameErrorRecord`/`computeLeaks`/`computeLeaksAndPersist` — the only wiring that has ever run was T027's deleted scratch script. Every ADR-0007 signal field on `GameLeakInput` (`winPAtPly20`, `winPAtEndgameEntry`, `endgameEntryMaterialSignature`, `winPAtPeakSustained`) plus `lostOnTime`/`winPBeforeTimeout`/`eco`/`baseSecs` is optional and computed nowhere in `src/`, so a naive T013 wiring would silently reproduce the "Elo cost 0" absurdity (M1 review M3) with no compile error. Additionally, `src/engine/pipeline.ts:68-85` evaluates only `fenBeforePly` for plies 1..N, so the position after each game's final move is never evaluated in the shipped pipeline (first review minor 2) — T027's script added that eval itself, meaning the validation ran on input the product cannot currently produce. T013 (report screen) should consume this module rather than wiring diagnosis itself; coordinate if T013 is dispatched concurrently.

## Acceptance criteria
- [ ] A `src/lib` (or `src/engine`) module — no React imports — that, given a username, loads persisted games/evals and produces `GameLeakInput[]` with **every** field populated where derivable: events via `buildGameErrorRecord` (with the previous-loss tilt context from the time-ordered game list), `eco`, `baseSecs`, `lostOnTime`/`winPBeforeTimeout`, `winPAtPly20`, `winPAtEndgameEntry` + `endgameEntryMaterialSignature`, `winPAtPeakSustained` — using deep-over-shallow eval preference and the player's own perspective (document each derivation; T027's completion notes describe the working approach)
- [ ] The module calls `computeLeaksAndPersist` and is the single seam T013 consumes
- [ ] Shallow pass evaluates the position after each game's final move (one extra eval per game), so the last move is gradable and `detectSwings` can flag it; resume logic still works
- [ ] Colocated unit tests: signal derivation hand-verified on fixture games (including a game whose winP fields must be `undefined` because evals are missing — conservative exclusion preserved), and a test proving leaks #5/#6/#7 receive non-zero pointsLost through the full wiring when the underlying signals warrant it
- [ ] `npm run check` green

## Files
`src/lib/diagnosis/wire.ts` (new, or a better-named sibling) + colocated test, `src/engine/pipeline.ts`, `src/engine/pipeline.test.ts`

## Out of scope
Report UI (T013); leak formulas (T028 owns the leak-#2 fix); re-running the real-data validation (fold into M2 review or a fresh validation task if desired).
