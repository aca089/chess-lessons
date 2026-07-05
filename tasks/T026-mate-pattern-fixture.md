---
id: T026
title: Complete the mate-pattern fixture set (T011 AC remedy)
phase: 3
status: in-progress
owner: implementer/sonnet/2026-07-05
depends_on: []
---

## Goal
Bring the mate-pattern positive fixtures up to the ≥4 hand-verified positions T011's acceptance criteria require.

## Context
M1 review major M4 (docs/reviews/M1-review-2026-07-05.md). T011's AC "≥4 hand-verified positions per motif (positive)" was checked while `src/lib/diagnosis/motifs/fixtures.ts` contains only 3 `mate-pattern` positives (its own completion notes say "mate-pattern ×3"). Add at least one more hand-verified non-back-rank mate position (e.g. a smothered mate or a mating attack ending mid-board) and record the mechanical verification (legal-move check against chess.js) in the fixture comment, per the existing fixture style.

## Acceptance criteria
- [ ] ≥4 `mate-pattern` positive fixtures, each hand-verified with a verification note; classifier tests pass on all
- [ ] Quick audit pass over the other motifs' fixture counts against the AC (≥4 positives each), fixing any other shortfall found
- [ ] `npm run check` green

## Files
`src/lib/diagnosis/motifs/fixtures.ts`, `src/lib/diagnosis/motifs/classify.test.ts`

## Out of scope
Checker logic changes (T022).
