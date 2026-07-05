---
id: T011
title: Tactical motif classifier
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T010]
---

## Goal
Classify missed-tactic events by motif (mate pattern, back rank, fork, pin/skewer, discovered attack, trapped piece, material capture) from deep-pass engine lines.

## Context
Classification order and definitions in docs/reference/diagnosis-taxonomy.md. Pure functions on chess.js positions: `classifyMotif(fenBefore, bestLine) → Motif`. Only deep-pass lines are eligible (ADR-0003). This is the fiddliest logic in the codebase — bias toward returning the `material-capture` fallback over a wrong specific label; a false "fork" claim shown to the user is worse than a vague one.

## Acceptance criteria
- [ ] Each motif checker implemented as its own tested function; classifier applies them in spec order
- [ ] Fork: after the key move, one piece attacks ≥2 pieces whose combined value ≥5 or includes the king
- [ ] Pin/skewer via ray alignment; discovered attack via unveiled attacker; back rank via heavy-piece mate on home rank; trapped piece via no-safe-squares
- [ ] Fixture suite: ≥4 hand-verified positions per motif (positive) and near-miss negatives for each; all pass
- [ ] Ambiguous/unrecognized → `material-capture` fallback, never a guess

## Files
`src/lib/diagnosis/motifs/**`, fixtures.

## Out of scope
Event extraction (T010); aggregation (T012); puzzle generation (T015).
