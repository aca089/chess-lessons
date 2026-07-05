---
id: T010
title: Per-game error event extraction
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T008]
---

## Goal
Turn a game's evals + clocks into the error-event records that all leak detection consumes.

## Context
Event record shape, error grades, and phase-tagging rules are specified exactly in docs/reference/diagnosis-taxonomy.md. Pure functions: `(Game, MoveEval[]) → ErrorEvent[]` — no DB access inside the extraction logic (caller wires it).

## Acceptance criteria
- [ ] winP grading per move (reuses `winprob.ts`), producing events for mistakes and blunders with drop, phase, clockBefore, timeSpent
- [ ] Phase tagging: opening/middlegame/endgame per spec rules, including material-count endgame boundary and endgame `materialSignature` (R-ending, pawn-ending, minor-piece, Q-ending)
- [ ] Conversion tracking per game: max sustained winP, flag `reachedWinning` (≥85 for 2+ moves) and final result
- [ ] Game-level record: events, acpl-equivalent (avg winP drop), reachedWinning, result, startedWithinMinutesOfPreviousLoss (for tilt, needs game endTimes)
- [ ] Exhaustive unit tests from fixture games with hand-checked expected events

## Files
`src/lib/diagnosis/events.ts`, `src/lib/diagnosis/phase.ts`, tests + fixtures.

## Out of scope
Motifs (T011); aggregation (T012).
