---
id: T030
title: Wire drill generation into the shipped flow
phase: 5
status: in-progress
owner: "implementer/sonnet/2026-07-06"
depends_on: []
---

## Goal
Make drill cards actually exist in the shipped app: `generateDrillsForUser` must run after leak recompute so the /drills screen has cards, satisfying T015's "generation runs after leak recompute for newly analyzed games" AC end-to-end and phase 5's exit criterion.

## Context
M2 review finding B1 (docs/reviews/M2-review-2026-07-06.md). `generateDrillsForUser` (`src/lib/drills/generate.ts:227`) has zero non-test callers — the drills screen reads `getDrillCards`, which nothing ever writes, so /drills is a permanent empty state for every real user. This is the M1-N2 pattern recurring: the tested seam exists, the last wiring mile does not, and no task owned it.

The natural seam: leak recompute already happens in `computeLeaksForUser` (`src/lib/diagnosis/wire.ts`), called by `useReport`/`useLeakDetail`. Options (implementer's pick, document the reasoning): (a) a combined `src/lib` function that runs leaks then drills, consumed by the report screen; (b) call `generateDrillsForUser` from `useReport` after `computeLeaksForUser` resolves; (c) trigger from the analyze pipeline's completion. Prefer whichever keeps `src/lib` React-free, avoids double-generating during the 5s report poll (generation is idempotent by `(gameId, ply)` bulkPut, so correctness is safe either way — this is about wasted work), and guarantees a user who goes straight to /drills after analysis still gets cards (note: today only /report triggers recompute — if you keep the report-screen trigger, the drills screen must trigger generation too or a user who skips the report sees no drills).

## Acceptance criteria
- [ ] After analysis completes (or on visiting /report or /drills with analyzed games), `generateDrillsForUser` has run: `drillCards` is populated for the active user
- [ ] A user who never visits /report still gets drill cards on /drills
- [ ] No duplicate-generation churn: repeated triggers (poll ticks, revisits) don't rewrite unchanged cards' `srs` state — regeneration must not reset `dueAt`/`interval`/`reps` on cards that already exist (check `putDrillCards`'s bulkPut overwrite semantics: preserve the existing card's `srs` when regenerating the same `(gameId, ply)`)
- [ ] Reject solution lines containing underpromotions (M2 review minor 6 — the drill UI auto-queens)
- [ ] Tests: end-to-end fake-indexeddb test proving analyzed games → cards visible to `getDrillCards`; srs-preservation-on-regeneration test
- [ ] `npm run check` green

## Files
`src/lib/drills/generate.ts` + test, the chosen trigger site (`src/features/report/useReport.ts` and/or `src/features/drills/useDrillSession.ts` and/or a new `src/lib` seam) + tests.

## Out of scope
SRS wiring (T031); real-data validation (T032).
