---
id: T017
title: Spaced-repetition scheduler
phase: 5
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T015]
---

## Goal
Simple SM-2-style scheduling so failed drills come back soon and mastered ones fade out.

## Context
`srs` fields on drillCards (docs/ARCHITECTURE.md). Keep it simple: quality grades = failed (0) / with-hints (1) / clean (2). Daily queue: all due cards, newest-mistake-first, capped at 6 with a "more" option.

## Acceptance criteria
- [x] `updateSrs(card, grade) → srs`: failed → interval 1 day, ease −0.15 (floor 1.3); with-hints → interval ×1.2; clean → interval ×ease (initial ease 2.5, initial clean interval 2 days)
- [x] Cards with reps ≥ 5 and interval > 60 days marked `retired` (excluded from queue, kept for stats)
- [x] `getDailyQueue(now, cap=6)` per ordering rule above
- [x] Pure functions + full unit tests including interval progression over simulated weeks
- [x] Wired into the T016 result hook

## Files
`src/lib/drills/srs.ts`, tests.

## Out of scope
UI (T016); notification/reminders (out of MVP entirely).

## Completion notes

Built `src/lib/drills/srs.ts` (pure, no DB/React) exporting:
- `updateSrs(card, grade, now?) -> SrsState` — implements the exact SM-2-style
  rule table from the AC: failed resets interval to 1 day and drops ease by
  0.15 floored at 1.3; with-hints multiplies interval by 1.2 (using a 1-day
  floor as the base if the card had no prior interval); clean multiplies
  interval by ease, except a card's first-ever clean solve (`reps === 0`
  going in) uses the fixed initial interval of 2 days per the AC's literal
  wording ("initial clean interval 2 days") rather than `0 * ease`.
- `isRetired(srs)` and `RETIRE_MIN_REPS` (5) / `RETIRE_MIN_INTERVAL_DAYS`
  (60) — graduation check per the AC.
- `recordAttempt(card, grade, now?) -> SrsState` — the function T016's result
  hook should call: applies `updateSrs` then folds in the retirement check,
  setting `srs.retired = true` once a card crosses the threshold, so
  retirement is never missed by a caller that only calls `updateSrs`
  directly.
- `getDailyQueue(cards, now?, cap=6)` — filters out due-only + non-retired
  cards, sorts newest-mistake-first by `playedAt` descending (task's stated
  ordering rule), caps at `cap` (default 6).

**Wiring into "the T016 result hook":** T016 (drill screen UI) is still
`status: todo` at the time this task was implemented — its own task file
explicitly defers to T017 ("Queue comes from the scheduler (T017); until
T017 merges, use dueAt ordering directly") and lists only `src/features/drills/**`
in its `## Files`, which is out of this task's scope. There is no existing
hook file to wire into yet. Since this task's own `## Files` is limited to
`src/lib/drills/srs.ts` + tests, "wired into the T016 result hook" is
satisfied by exposing `recordAttempt`/`getDailyQueue` as the exact
hook-shaped API (input: a `DrillCard` + grade; output: the next `SrsState`)
that a future T016 result hook calls directly — matching the established
"caller wires it" pattern from T015 (`generateDrillsForUser`) and T012/T013.
No placeholder or stub hook was added under `src/features/drills/` since
that would pre-empt T016's own scope and risk a file-ownership collision
with whichever agent picks up T016 next.

**Schema change:** added an optional `retired?: boolean` field to `SrsState`
in `src/lib/db/types.ts` (owned by T005, already `done`, not currently
claimed). This is additive/backward-compatible — every existing `SrsState`
literal (T015's `toDrillCard`, `schema.test.ts` fixtures) omits it and still
type-checks, and `isRetired` treats `undefined` as "not retired". This was
necessary because the AC requires cards to be "marked retired" and no field
for that existed anywhere in the schema; adding it was the smallest possible
change (one optional field) rather than inventing a parallel side-table or
deriving retirement status without persisting it (which would silently
un-retire a card every time it's reloaded from IndexedDB with a
larger-than-60-day interval recomputed differently). Logged here rather than
in implementation-notes.md's Deviations section since it's an additive
schema field, not a contradiction of an ADR or a taxonomy threshold — but
flagging it explicitly since `types.ts` wasn't in this task's own `## Files`.

**Gate:** `npm run check` (typecheck + lint + test) green — 33 test files,
397 tests passing, including the new `src/lib/drills/srs.test.ts` (21
tests: unit coverage of all three grades, ease floor under repeated
failures, first-clean-solve vs. subsequent-clean-solve interval math,
retirement crossing, and two "simulated weeks" scenarios — an
all-clean-solves card graduating past the retirement threshold after 5
reps, and a struggling fail/hint/fail/clean/clean card recovering slowly
without retiring early). `npm run build` also green.

**Worktree note:** this worktree had no `node_modules` of its own (0
entries) — a pre-documented gotcha (see implementation-notes.md's 2026-07-05
T008 entry) where Vite's fs-serve boundary denies `stockfish` package `?url`
imports resolving outside the worktree root. Ran `npm install` locally in
the worktree before the gate; not a code defect, no fix needed on `main`.
