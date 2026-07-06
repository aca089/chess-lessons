---
id: T030
title: Wire drill generation into the shipped flow
phase: 5
status: done
owner: "implementer/sonnet/2026-07-06"
depends_on: []
---

## Goal
Make drill cards actually exist in the shipped app: `generateDrillsForUser` must run after leak recompute so the /drills screen has cards, satisfying T015's "generation runs after leak recompute for newly analyzed games" AC end-to-end and phase 5's exit criterion.

## Context
M2 review finding B1 (docs/reviews/M2-review-2026-07-06.md). `generateDrillsForUser` (`src/lib/drills/generate.ts:227`) has zero non-test callers — the drills screen reads `getDrillCards`, which nothing ever writes, so /drills is a permanent empty state for every real user. This is the M1-N2 pattern recurring: the tested seam exists, the last wiring mile does not, and no task owned it.

The natural seam: leak recompute already happens in `computeLeaksForUser` (`src/lib/diagnosis/wire.ts`), called by `useReport`/`useLeakDetail`. Options (implementer's pick, document the reasoning): (a) a combined `src/lib` function that runs leaks then drills, consumed by the report screen; (b) call `generateDrillsForUser` from `useReport` after `computeLeaksForUser` resolves; (c) trigger from the analyze pipeline's completion. Prefer whichever keeps `src/lib` React-free, avoids double-generating during the 5s report poll (generation is idempotent by `(gameId, ply)` bulkPut, so correctness is safe either way — this is about wasted work), and guarantees a user who goes straight to /drills after analysis still gets cards (note: today only /report triggers recompute — if you keep the report-screen trigger, the drills screen must trigger generation too or a user who skips the report sees no drills).

## Acceptance criteria
- [x] After analysis completes (or on visiting /report or /drills with analyzed games), `generateDrillsForUser` has run: `drillCards` is populated for the active user
- [x] A user who never visits /report still gets drill cards on /drills
- [x] No duplicate-generation churn: repeated triggers (poll ticks, revisits) don't rewrite unchanged cards' `srs` state — regeneration must not reset `dueAt`/`interval`/`reps` on cards that already exist (check `putDrillCards`'s bulkPut overwrite semantics: preserve the existing card's `srs` when regenerating the same `(gameId, ply)`)
- [x] Reject solution lines containing underpromotions (M2 review minor 6 — the drill UI auto-queens)
- [x] Tests: end-to-end fake-indexeddb test proving analyzed games → cards visible to `getDrillCards`; srs-preservation-on-regeneration test
- [x] `npm run check` green

## Files
`src/lib/drills/generate.ts` + test, the chosen trigger site (`src/features/report/useReport.ts` and/or `src/features/drills/useDrillSession.ts` and/or a new `src/lib` seam) + tests.

## Out of scope
SRS wiring (T031); real-data validation (T032).

## Completion notes

Chose options (b) + the drills-screen fallback together, per the Context's own note that keeping
only the report-screen trigger leaves /drills-only visitors with no cards: `generateDrillsForUser`
now runs from **both** `useReport` (right after `computeLeaksForUser`, only once `hasEnoughData`)
and `useDrillSession` (on every load, before reading `getDrillCards`) — both call sites swallow
generation errors so a drill-generation failure never blanks the report or the drills screen.

Fixed two real bugs surfaced while wiring this in (both logged under Deviations, T030 entry):
1. `generateDrillsForUser` (`src/lib/drills/generate.ts`) used a plain `bulkPut`, which reset a
   regenerated card's `srs` back to the fresh-card default every call — violated this task's own
   "no duplicate-generation churn" AC. Fixed by loading existing cards first and splicing each
   regenerated card's `id`-matched `srs` back on before persisting.
2. `useDrillSession` (`src/features/drills/useDrillSession.ts`) called `generateDrillsForUser(db,
   username)` without its own captured `now`, so a freshly generated card's `dueAt` (stamped via
   the generator's internal `Date.now()`) could land after the hook's own stable `now` used to
   filter the daily queue — a brand-new card could silently fail to appear in its own first queue.
   Fixed by threading `now` through: `generateDrillsForUser(db, username, now)`.

Also added the M2-review-minor-6 fix: `generate.ts`'s `classifyEvent` now rejects any solution
line containing an underpromotion (SAN `=N`/`=R`/`=B`) via a new `RejectionReason: 'underpromotion'`,
since the drill UI's move input auto-queens and could never enter the actually-correct move.

Fixed a pre-existing, previously-latent test race in `src/features/drills/index.test.tsx`'s
`clickSquare` helper (exposed, not caused, by the extra async work now in `useDrillSession`'s load
effect): react-chessboard mounts its squares one tick after the "white to move" caption renders
(it measures its container via ResizeObserver first). `clickSquare` now `waitFor`s the target
square to exist before clicking rather than assuming it's already there.

Files touched:
- `src/lib/drills/generate.ts` — srs-preserving regeneration, underpromotion rejection
- `src/lib/drills/generate.test.ts` — srs-preservation test, underpromotion accept/reject tests
- `src/features/report/useReport.ts` — trigger `generateDrillsForUser` after leak recompute
- `src/features/report/useReport.test.tsx` — new file: end-to-end analyzed-games → `getDrillCards`
  test, plus an srs-preservation-across-re-render test through the real hook
- `src/features/drills/useDrillSession.ts` — trigger `generateDrillsForUser` on load, `now` threaded
  through
- `src/features/drills/index.test.tsx` — new /drills-only end-to-end test (T030); `clickSquare`
  race fix
- `implementation-notes.md` — Deviations entry for the three sub-fixes above

Gate: `npm run check` green (typecheck clean, lint clean, 478/478 tests passed across 44 files).
`npm run build` green (vite build succeeds; pre-existing >500kB chunk-size warning is unrelated to
this task).
