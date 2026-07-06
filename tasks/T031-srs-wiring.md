---
id: T031
title: Wire the SM-2 scheduler into the drill screen; single getDailyQueue
phase: 5
status: done
owner: implementer/sonnet/2026-07-06
depends_on: []
---

## Goal
The shipped drill screen must use T017's real SM-2 scheduler — `recordAttempt` for grading and srs.ts's `getDailyQueue` (with retired-card exclusion) for the queue — instead of the T016 placeholder, satisfying T017's "wired into the T016 result hook" AC and phase 5's "spaced repetition" exit criterion.

## Context
M2 review finding B2 (docs/reviews/M2-review-2026-07-06.md). `recordAttempt` and srs.ts's `getDailyQueue` (`src/lib/drills/srs.ts:105,117`) have no non-test callers. `useDrillSession` defaults to `defaultSrsResultHook` (fixed delays, no interval/ease math, never sets `retired`), and the queue comes from a *second* `getDailyQueue` in `src/features/drills/session.ts:31` that doesn't exclude retired cards. T016 and T017 each closed their AC assuming the other would connect them (a parallel-lane reconciliation failure — see the review for the timeline).

Grade mapping is already aligned: `session.ts`'s `DrillGrade` ('failed' | 'with-hints' | 'clean') matches `srs.ts`'s `SrsGrade` values.

## Acceptance criteria
- [x] `useDrillSession` grades finished cards via `recordAttempt` (which applies `updateSrs` + retirement); `defaultSrsResultHook` and `PLACEHOLDER_REVIEW_DELAY_MS` are deleted (or reduced to a test-only injection point, not the shipped default)
- [x] The queue uses `src/lib/drills/getDailyQueue` (dueAt filter + retired exclusion + newest-mistake-first + cap); the duplicate in `session.ts` is deleted and its tests migrated/merged (M2 review minor 3)
- [x] A card solved clean repeatedly progresses 2 days → ×ease → … and eventually retires (reps ≥ 5, interval > 60 days) — asserted through the hook, not just the pure functions
- [x] `now` stays captured-once across a session per the T016 deviation entry's warning (no per-render recompute regression)
- [x] `npm run check` green

## Files
`src/features/drills/useDrillSession.ts`, `src/features/drills/session.ts` (+ tests), `src/features/drills/index.test.tsx` if assertions reference placeholder timings.

## Out of scope
Drill generation wiring (T030); SM-2 formula changes (T017's math is correct and tested — reuse, don't rewrite).

## Completion notes

Wired T017's real SM-2 scheduler into the shipped drill screen, closing B2 from the M2 review.

**`src/features/drills/useDrillSession.ts`**: `defaultSrsResultHook` now calls `recordAttempt`
(`src/lib/drills/srs.ts`) instead of the fixed-delay `PLACEHOLDER_REVIEW_DELAY_MS` table (deleted).
The queue load now imports `getDailyQueue` from `src/lib/drills/srs.ts` (positional `cap` arg,
dueAt filter + retired exclusion + newest-mistake-first, already fully unit-tested in
`srs.test.ts`) instead of the local `session.ts` copy. `SrsResultHook`/`options.resultHook` stays
as the test-injection seam the task allowed ("or reduced to a test-only injection point, not the
shipped default") — no shipped call site overrides it. The existing `fallbackNow`
(`useState(() => Date.now())`) stable-`now` pattern from the T016 deviation entry was untouched;
the queue-load effect's deps (`[db, username, now, cap]`) are unchanged.

**`src/features/drills/session.ts`**: deleted the duplicate `getDailyQueue`/`QueueOptions`
(M2 review minor 3); this module now only owns the card-session state machine
(`attemptMove`/`gradeSession`/etc.), which still produces the `DrillGrade` `recordAttempt`
consumes — no changes to that logic. Updated the file's header comment to point at `srs.ts` as
the single source of truth for the queue.

**`src/features/drills/session.test.ts`**: removed the `getDailyQueue` describe block and its
now-unused import; that coverage already existed (and stays) in `src/lib/drills/srs.test.ts`'s
own `getDailyQueue` describe block (due-filter, newest-first, cap, retired-exclusion,
graduated-without-flag-exclusion) — no coverage was lost, just de-duplicated per the AC's
"tests migrated/merged" wording.

**`src/features/drills/useDrillSession.test.ts`** (new): integration test using
`@testing-library/react`'s `renderHook`/`act` against a real (`fake-indexeddb`) `ChessLeakDatabase`
instance, asserting through the hook rather than the pure functions per the AC:
1. one clean solve persists real SM-2 fields (`reps`, `ease`, `interval`, `dueAt`) matching
   `recordAttempt`'s output, not the placeholder's shape;
2. a card solved clean on every visit progresses through the documented interval sequence
   (2, 5, 12.5, 31.25, 78.125 days), retires at the 5th clean solve (`reps===5`,
   `interval>60`), and — critically — is excluded from the queue by a subsequent re-render even
   once its (now huge) `dueAt` has passed, proving the hook's queue call is the retiring
   `getDailyQueue`, not the old non-excluding one;
3. a regression guard for the T016 per-render-`now`-recompute bug: finishing the only card in
   the queue and re-rendering with no explicit `now` option leaves the session complete rather
   than resetting.

No deviations. `docs/reference/diagnosis-taxonomy.md` untouched — this is pure wiring, no
threshold or formula changes (T017's SM-2 math was reused exactly, per "Out of scope").

**Gate**: `npm run check` — typecheck clean, lint clean, `test:run` 45 files / 477 tests passed
(was 43 files / 472 tests before this task: +1 new file `useDrillSession.test.ts` with 3 tests,
net +1 test in `session.test.ts` removal balanced by additions elsewhere). `npm run build` green
(pre-existing >500 kB Stockfish-asset chunk warning only, unchanged from the M2 review baseline).

**Files touched**: `src/features/drills/useDrillSession.ts`, `src/features/drills/session.ts`,
`src/features/drills/session.test.ts`, `src/features/drills/useDrillSession.test.ts` (new).
