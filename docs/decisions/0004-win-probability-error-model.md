# ADR-0004: Win-probability error model over raw centipawns

- Status: accepted
- Date: 2026-07-04
- Author: Atul + Fable 5 (planning)

## Context

Raw centipawn-loss thresholds misfire at the extremes: going from +6 to +4 is flagged as a "blunder" though the game is still winning, while +1.5 to 0.0 (a genuine catastrophe in a close game) can slip under a fixed cp threshold in noisy positions.

## Decision

All error detection converts engine cp scores to win probability using the lichess logistic formula (constant 0.00368208) and grades errors by winP drop: ≥10 inaccuracy, ≥20 mistake, ≥30 blunder. Mate scores map to winP 100/0. Full formulas live in docs/reference/diagnosis-taxonomy.md, implemented once in `src/lib/diagnosis/` and imported everywhere else.

## Consequences

Error grading matches player intuition in won/lost positions and enables the capped Elo-cost ranking formula. The winP function is the single most unit-tested function in the codebase; changing its constants requires a superseding ADR because every leak threshold downstream assumes it.
