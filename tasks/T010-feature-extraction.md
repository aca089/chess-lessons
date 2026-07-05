---
id: T010
title: Per-game error event extraction
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T008]
---

## Goal
Turn a game's evals + clocks into the error-event records that all leak detection consumes.

## Context
Event record shape, error grades, and phase-tagging rules are specified exactly in docs/reference/diagnosis-taxonomy.md. Pure functions: `(Game, MoveEval[]) → ErrorEvent[]` — no DB access inside the extraction logic (caller wires it).

## Acceptance criteria
- [x] winP grading per move (reuses `winprob.ts`), producing events for mistakes and blunders with drop, phase, clockBefore, timeSpent
- [x] Phase tagging: opening/middlegame/endgame per spec rules, including material-count endgame boundary and endgame `materialSignature` (R-ending, pawn-ending, minor-piece, Q-ending)
- [x] Conversion tracking per game: max sustained winP, flag `reachedWinning` (≥85 for 2+ moves) and final result
- [x] Game-level record: events, acpl-equivalent (avg winP drop), reachedWinning, result, startedWithinMinutesOfPreviousLoss (for tilt, needs game endTimes)
- [x] Exhaustive unit tests from fixture games with hand-checked expected events

## Files
`src/lib/diagnosis/events.ts`, `src/lib/diagnosis/phase.ts`, tests + fixtures.

## Out of scope
Motifs (T011); aggregation (T012).

## Completion notes

Built two pure modules, no React/DB imports, both exported through `src/lib/diagnosis/index.ts`:

- `src/lib/diagnosis/phase.ts` — `tagPhase(ply, fenBefore, stillInEcoLine?)` (opening = plies
  1-20 or `stillInEcoLine`, endgame = total non-pawn material ≤ 12 via chess.js `board()`,
  else middlegame) and `materialSignature(fen)` (Q-ending > R-ending > minor-piece >
  pawn-ending priority, matching the taxonomy's leak-#7 grouping). Exposes the threshold
  constants (`OPENING_PLY_LIMIT`, `ENDGAME_MATERIAL_THRESHOLD`) and a `totalNonPawnMaterial`
  helper for testability.
- `src/lib/diagnosis/events.ts` — `extractErrorEvents(game: Game, username, evals: MoveEval[])
  → ErrorEvent[]` grades every one of `username`'s own moves via `winPDrop`/`gradeDrop` from
  `winprob.ts`, keeping only mistake/blunder grade (inaccuracies are graded but not emitted as
  events, matching the AC's "producing events for mistakes and blunders" wording), tags phase,
  and attaches `materialSignature` only for endgame-phase events. Deep-pass evals override
  shallow for the same ply (mirrors the `moveEvals` table invariant in ARCHITECTURE.md).
  `averageWinPDrop` (the ACPL-equivalent), `reachedWinning` (≥85 winP sustained 2+ of the
  player's own moves), `resultFor`/`isLossResult`, and `buildGameErrorRecord` (the full
  game-level record) round out the acceptance criteria. Tilt's "started within N minutes of a
  previous loss" is computed from a caller-supplied `{ endTime }` for the previous loss —
  extraction itself never touches the DB or a game history array, per the task's "caller wires
  it" contract; T012 (aggregation) is expected to walk the player's time-ordered games and pass
  the correct previous-loss context per game.

Tests: `src/lib/diagnosis/phase.test.ts` (13 tests, hand-computed material totals on synthetic
FENs) and `src/lib/diagnosis/events.test.ts` (21 tests) — synthetic single/multi-ply games with
hand-derived winP-drop values (verified via a scratch Node script using the exact lichess
formula) covering grade boundaries, mate saturation, deep-overwrites-shallow, per-player move
filtering, endgame material-signature tagging, conversion sustain logic, and the tilt window's
inclusive/exclusive boundary — plus two tests that round-trip a real fixture
(`src/test/fixtures/win-no-increment.json`) through the actual `parseGame` parser to exercise
the full `(Game, MoveEval[]) -> ErrorEvent[]` contract end-to-end with fabricated evals (no live
engine in unit tests).

Files touched: `src/lib/diagnosis/events.ts`, `src/lib/diagnosis/phase.ts`,
`src/lib/diagnosis/events.test.ts`, `src/lib/diagnosis/phase.test.ts`,
`src/lib/diagnosis/index.ts` (barrel exports). No new fixtures added — reused the three
existing ones in `src/test/fixtures/`.

Gate: `npm run check` (typecheck + lint + vitest) green — 141 tests passed across 14 files.
`npm run build` green.

No deviations from the spec.
