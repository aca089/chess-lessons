---
id: T028
title: Fix leak #2 timeout cost inversion; correct ADR-0007's leak-2 paragraph
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Charge a loss on time from a winP >= 50 position what it actually forfeited — `winPBeforeTimeout`, not `100 − winPBeforeTimeout` — and fix ADR-0007's "reviewed for consistency" paragraph so the user accepts a correct document.

## Context
M1 re-review finding N1 (docs/reviews/M1-re-review-2026-07-05.md). `src/lib/diagnosis/leaks.ts:321` scores a timeout loss as `100 - winPBeforeTimeout`: flag-falling while completely winning (winP 95) costs 5 points, while flag-falling in an equal position costs 50 — inverted relative to both the taxonomy's drop semantics (drop = winP before − winP after, and winP after a loss is 0) and ADR-0007's winP-forfeited philosophy. ADR-0007's final Decision bullet notices the discrepancy and then rationalizes it with non-arithmetic reasoning; the two expressions are equal only at winP = 50. ADR-0007 is still `proposed`, so revising it now (before user acceptance) is an ordinary revision, not a supersession.

## Acceptance criteria
- [x] `detectTimePressureErrors`'s timeout clause charges `winPBeforeTimeout` (winP forfeited to the 0-winP loss result), still gated on `winPBeforeTimeout >= 50`
- [x] Unit tests with hand-computed expectations, including the inversion case: a timeout from winP 90 costs 90 (not 10)
- [x] ADR-0007's leak-#2 paragraph rewritten to state the corrected formula plainly (it is still `proposed`; note the revision in the ADR body) — do not mark it accepted; that is the user's call
- [x] While in `resultToWinP`: add chess.com's `50move` draw code to `DRAW_RESULTS` (re-review minor 3), with a test
- [x] `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`, `docs/decisions/0007-winp-forfeited-game-level-leak-scoring.md`

## Out of scope
Accepting ADR-0007 (user-owned); pipeline wiring (T029); any other leak's formula.

## Completion notes

Fixed the timeout-loss charge in `detectTimePressureErrors` (`src/lib/diagnosis/leaks.ts`): the
event drop is now `game.winPBeforeTimeout ?? 0` (still gated on `winPBeforeTimeout >= 50`),
replacing the inverted `100 - (game.winPBeforeTimeout ?? 0)`. Also added `'50move'` to
`DRAW_RESULTS` in `resultToWinP` per re-review minor 3.

Tests added in `src/lib/diagnosis/leaks.test.ts`:
- `detectTimePressureErrors`: a timeout from winP 90 now costs 90 (the exact inversion case from
  N1, which used to cost 10); a timeout from winP 50 still costs 50 (the fixed point where the old
  and new formulas coincide, kept as a regression guard).
- `resultToWinP('50move')` → 50.

Rewrote ADR-0007's leak-#2 "reviewed for consistency" bullet
(`docs/decisions/0007-winp-forfeited-game-level-leak-scoring.md`) to state plainly that the
original text's claim of consistency was wrong, derive the corrected formula
(`winPBeforeTimeout - resultToWinP('timeout') = winPBeforeTimeout - 0`), and explain why the old
`100 - winPBeforeTimeout` was the mirror image (worse position before timeout → charged more;
better position → charged less). Added a `Revised:` line under the frontmatter-style header
noting T028's correction; **status left as `proposed`** — acceptance is the user's call per the
task's out-of-scope note.

Files touched: `src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`,
`docs/decisions/0007-winp-forfeited-game-level-leak-scoring.md`, plus this task file and
`tasks/TASKS.md` for claim/close bookkeeping.

Gate: `npm run check` green (24 test files, 321 tests, typecheck + lint clean) and `npm run build`
green, both run inside this task's isolated worktree
(`.claude/worktrees/agent-ad279f4ae500992d9`) after a fresh local `npm install` (this worktree had
no `node_modules`, consistent with the T006/T008 gotchas already logged in
`implementation-notes.md` — no new note needed).

No deviations. No new ADR needed (this task's own scope was correcting an existing proposed ADR's
text, not introducing a new threshold).
