---
id: T031
title: Wire the SM-2 scheduler into the drill screen; single getDailyQueue
phase: 5
status: in-progress
owner: implementer/sonnet/2026-07-06
depends_on: []
---

## Goal
The shipped drill screen must use T017's real SM-2 scheduler — `recordAttempt` for grading and srs.ts's `getDailyQueue` (with retired-card exclusion) for the queue — instead of the T016 placeholder, satisfying T017's "wired into the T016 result hook" AC and phase 5's "spaced repetition" exit criterion.

## Context
M2 review finding B2 (docs/reviews/M2-review-2026-07-06.md). `recordAttempt` and srs.ts's `getDailyQueue` (`src/lib/drills/srs.ts:105,117`) have no non-test callers. `useDrillSession` defaults to `defaultSrsResultHook` (fixed delays, no interval/ease math, never sets `retired`), and the queue comes from a *second* `getDailyQueue` in `src/features/drills/session.ts:31` that doesn't exclude retired cards. T016 and T017 each closed their AC assuming the other would connect them (a parallel-lane reconciliation failure — see the review for the timeline).

Grade mapping is already aligned: `session.ts`'s `DrillGrade` ('failed' | 'with-hints' | 'clean') matches `srs.ts`'s `SrsGrade` values.

## Acceptance criteria
- [ ] `useDrillSession` grades finished cards via `recordAttempt` (which applies `updateSrs` + retirement); `defaultSrsResultHook` and `PLACEHOLDER_REVIEW_DELAY_MS` are deleted (or reduced to a test-only injection point, not the shipped default)
- [ ] The queue uses `src/lib/drills/getDailyQueue` (dueAt filter + retired exclusion + newest-mistake-first + cap); the duplicate in `session.ts` is deleted and its tests migrated/merged (M2 review minor 3)
- [ ] A card solved clean repeatedly progresses 2 days → ×ease → … and eventually retires (reps ≥ 5, interval > 60 days) — asserted through the hook, not just the pure functions
- [ ] `now` stays captured-once across a session per the T016 deviation entry's warning (no per-render recompute regression)
- [ ] `npm run check` green

## Files
`src/features/drills/useDrillSession.ts`, `src/features/drills/session.ts` (+ tests), `src/features/drills/index.test.tsx` if assertions reference placeholder timings.

## Out of scope
Drill generation wiring (T030); SM-2 formula changes (T017's math is correct and tested — reuse, don't rewrite).
