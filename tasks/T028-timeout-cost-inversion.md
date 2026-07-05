---
id: T028
title: Fix leak #2 timeout cost inversion; correct ADR-0007's leak-2 paragraph
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Charge a loss on time from a winP >= 50 position what it actually forfeited — `winPBeforeTimeout`, not `100 − winPBeforeTimeout` — and fix ADR-0007's "reviewed for consistency" paragraph so the user accepts a correct document.

## Context
M1 re-review finding N1 (docs/reviews/M1-re-review-2026-07-05.md). `src/lib/diagnosis/leaks.ts:321` scores a timeout loss as `100 - winPBeforeTimeout`: flag-falling while completely winning (winP 95) costs 5 points, while flag-falling in an equal position costs 50 — inverted relative to both the taxonomy's drop semantics (drop = winP before − winP after, and winP after a loss is 0) and ADR-0007's winP-forfeited philosophy. ADR-0007's final Decision bullet notices the discrepancy and then rationalizes it with non-arithmetic reasoning; the two expressions are equal only at winP = 50. ADR-0007 is still `proposed`, so revising it now (before user acceptance) is an ordinary revision, not a supersession.

## Acceptance criteria
- [ ] `detectTimePressureErrors`'s timeout clause charges `winPBeforeTimeout` (winP forfeited to the 0-winP loss result), still gated on `winPBeforeTimeout >= 50`
- [ ] Unit tests with hand-computed expectations, including the inversion case: a timeout from winP 90 costs 90 (not 10)
- [ ] ADR-0007's leak-#2 paragraph rewritten to state the corrected formula plainly (it is still `proposed`; note the revision in the ADR body) — do not mark it accepted; that is the user's call
- [ ] While in `resultToWinP`: add chess.com's `50move` draw code to `DRAW_RESULTS` (re-review minor 3), with a test
- [ ] `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`, `docs/decisions/0007-winp-forfeited-game-level-leak-scoring.md`

## Out of scope
Accepting ADR-0007 (user-owned); pipeline wiring (T029); any other leak's formula.
