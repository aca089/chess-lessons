---
id: T038
title: Drill explanations — why the best move works, why yours fails
phase: 8
status: done
owner: implementer/sonnet/2026-07-07
depends_on: []
---

## Goal
Turn drills from graded puzzles into teaching moments: after every drill, explain in plain language why the solution works and why the player's original move loses.

## Context
Owner decision 2026-07-06 (twice in one review — this is the heart of "help people learn"), now a product principle in docs/PRODUCT.md ("Teach, don't just grade"). No LLM available (ADR-0001: no paid services) — explanations are template-based, synthesized from data we already have or can compute on-device: the motif classification (T011's checkers are reusable pure functions), the deep-pass best line, winP before/after, material accounting along a line, and mate detection. An LLM-written-prose upgrade is a future ADR, not this task.

For "why your move fails" the card stores the user's move but not its refutation — compute it on demand with the existing engine (`evaluate` on the position after the user's move, movetime-bounded), then cache it on the drill card so it's computed once.

## Acceptance criteria
- [x] `src/lib/drills/explain.ts` (pure): `explainBest(fen, solutionLine, motif?) → Explanation` — states what the move achieves: mate in N, wins material (piece + how, using motif language: "forks king and rook"), escapes/saves, or keeps a winning advantage; includes the key follow-up moves in SAN
- [x] `explainUserMove(fen, userMove, refutationLine, evalAfter) → Explanation` — states the punishment: opponent's best reply and its consequence ("Qxb2 runs into Rb1 — the queen is trapped; you go from +2.1 to −3.4")
- [x] Honesty rule: when templates can't name a specific mechanism, fall back to the eval story ("this keeps your +5 advantage; your move gave most of it back") — never emit a wrong specific claim (same philosophy as T011's motif fallback)
- [x] Drill UI: solving (or revealing) a card shows "Why this works" with the solution line steppable on the board; failing additionally shows "Why your move doesn't work" with the refutation steppable; refutation computed on demand via the engine and cached on the card
- [x] Numbers shown to users are winP/eval framed simply (reuse existing formatting conventions from leak detail)
- [x] Unit tests: fixture cards per motif (fork/pin/back-rank/hanging/mate) assert the templated prose names the right mechanism, piece, and squares; fallback path tested; `npm run check` green

## Files
`src/lib/drills/explain.ts` (+ tests), `src/features/drills/**` (explanation panels, line stepper), minor reuse of `src/engine` evaluate API (no engine internals changes).

## Out of scope
LLM prose (future ADR); explanations on the leak-detail evidence list (natural follow-up, file it if cheap); practice-library cards (T039 reuses this module).

## Completion notes

Built:
- `src/lib/drills/explain.ts` (+ `explain.test.ts`, 16 tests): pure `explainBest(fen, solutionLine, motif?)` and
  `explainUserMove(fen, userMove, refutationLine, evalAfter)`. Classification order mirrors T011's
  `classifyMotif` (mate → fork → pin/skewer → discovered-attack → trapped-piece → material-capture),
  reusing `applyLine`/`allPieces`/`PIECE_VALUES` from `src/lib/diagnosis/motifs/board.ts` and
  `materialSwing`/`isHangingPieceCapture` from `src/lib/diagnosis/leaks.ts` rather than reimplementing
  board logic. Numbers are winP percentages (`Math.round`), matching leak-detail's own rounding
  convention (`Cost ≈X win-probability points`) — no new pawn-unit ("+2.1") formatter was invented per
  the AC's "reuse existing formatting conventions" clause.
- `src/features/drills/refutation.ts` (+ tests): `computeRefutation(engine, card)` evaluates the
  position right after the user's original move via the existing `Engine.evaluate` API (no engine
  internals touched), short-circuiting checkmate/stalemate/insufficient-material the same way
  `pipeline.ts`'s (private, unexported) `evaluateTerminalOrSearch` does — see Deviations below.
  `getOrComputeRefutation(db, engine, username, cardId)` is the cache-or-compute wrapper, persisting
  onto `DrillCard.refutation` (new field, see Deviations) so a card's refutation is computed once.
- `src/features/drills/lineStepper.ts` (+ tests): pure `lineStepPositions(startFen, line)` → FEN per
  step, used by the new `ExplanationPanel.tsx` (steppable board + step buttons, reuses the existing
  read-only `Board` component) for both "Why this works" and "Why your move doesn't work".
- `src/features/drills/useCardExplanation.ts`: wires `explainBest`/`explainUserMove` into the drill
  screen — computes the best-line explanation once a card is complete, and lazily computes the
  refutation (only for `failed` cards) via an injectable engine factory (defaults to `createEngine`
  from `src/engine`).
- `src/features/drills/index.tsx`: the completion flow changed from "auto-advance on solve/reveal" to
  "pause on an explanation screen with a Continue button" — see Deviations below. `index.test.tsx`
  updated accordingly (mocks `../../engine` per the existing analyze-screen convention, adds a
  `clickContinue()` helper, and adds two new assertions: the mate-in-1 fixture's "Why this works" names
  "mate in 1", and a failed card's "Why your move doesn't work" names the mocked engine's scripted
  reply).

Files touched: `src/lib/drills/explain.ts`, `src/lib/drills/explain.test.ts` (new);
`src/features/drills/refutation.ts`, `refutation.test.ts`, `lineStepper.ts`, `lineStepper.test.ts`,
`ExplanationPanel.tsx`, `useCardExplanation.ts` (new); `src/features/drills/index.tsx`,
`index.test.tsx` (modified); `src/lib/db/types.ts` (one additive field, see Deviations).

Gate: `npm run check` green — typecheck clean, lint clean, 528/528 tests across 54 files (including
16 new `explain.test.ts`, 6 new `refutation.test.ts`, 4 new `lineStepper.test.ts`, and 10 updated
`index.test.tsx` tests). `npm run build` green.

Gotcha for the next agent: this worktree had no local `node_modules` (same class of issue as the
T006/T008 gotchas already logged) — ran `npm install` locally before the gate.
