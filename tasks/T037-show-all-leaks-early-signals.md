---
id: T037
title: Report all detected leaks with early-signal floor of 2
phase: 8
status: done
owner: "implementer/sonnet/2026-07-07"
depends_on: []
---

## Goal
Lower the leak reporting floor to 2 samples and show every detected leak in the ranked report (no top-3 cutoff), with honest confidence labeling.

## Context
Owner decision 2026-07-06, now specified in docs/reference/diagnosis-taxonomy.md ("Reporting floor" paragraph — read it, the semantics are exact) and docs/PRODUCT.md ("Confidence, not silence"). Summary: floor = 2 of the leak's sample unit; below the old "full confidence at" minimums → "early signal" label with exact counts; single-sample detections → collecting-evidence section; the report lists all reported leaks ranked by the existing eloCost × bandWeight.

## Acceptance criteria
- [x] `detectLeaks`/`computeLeaks` report any leak at ≥2 of its sample unit; result carries an `earlySignal` flag when below the full-confidence minimum; confidence formula unchanged
- [x] Report screen renders ALL reported leaks ranked (remove the top-3 cap); the top of the list keeps its visual emphasis; early-signal leaks show the label + exact sample count ("early signal — 2 games")
- [x] Collecting-evidence section now holds only single-sample detections
- [x] Deltas (T018) and trends (T020) window minimums intentionally unchanged — per the taxonomy note; add a code comment where the thresholds diverge so nobody "unifies" them later
- [x] Existing tests updated to the new floor; new tests: a 2-event leak is reported+flagged, a 1-event detection lands in collecting; `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts` (+ its tests), `src/features/report/**` (list rendering, labels, copy).

## Out of scope
Drill changes (T038/T039); threshold changes other than the reporting floor.

## Completion notes

Built:
- `src/lib/diagnosis/leaks.ts`: added `REPORTING_FLOOR = 2` (the new, lower gate for appearing in
  the report at all, separate from `MIN_SAMPLE`, the full-confidence minimum) and exported the
  previously-private `sampleUnitIsGames` helper so `rank.ts` can label a leak's sample unit
  ("events" vs "games") without re-deriving/duplicating the `>= 5` boundary.
- `src/lib/diagnosis/rank.ts`: `Leak` gained `sampleSize`, `meetsReportingFloor`, `earlySignal`,
  and `sampleUnit` fields. `computeLeaks`'s ranked/collecting split now gates on
  `meetsReportingFloor` (>= 2) instead of `meetsMinSample` (>= the old full-confidence minimum);
  `earlySignal` is true when reported but still below `minSample`. `meetsMinSample` itself is
  unchanged and still drives `confidence`/`confidenceTier` (confidence formula untouched, per AC).
- `src/features/report/evidenceLine.ts`: added `earlySignalLabel(leak)` → "Early signal — 2
  events"/"Early signal — 2 games" (singular at exactly 1), driven by the new `sampleUnit` field
  so it never has to guess events-vs-games from ambiguous counts.
- `src/features/report/index.tsx`: removed the top-3 `.slice(0, 3)` cap — the report now maps over
  the full `ranked` array. Added `TOP_EMPHASIS_COUNT = 3` so the first 3 cards keep a slightly
  heavier visual treatment (border/shadow) without truncating the list. Added `EarlySignalBadge`
  (sky-colored pill, renders only when `leak.earlySignal`) next to the existing confidence badge.
  Reworded the collecting-evidence section's helper text to reflect that it's now single-sample
  detections only, not a general "not enough data" bucket. Doc comment at the top of the file
  rewritten to describe the new no-cap/early-signal behavior.
- `src/lib/diagnosis/deltas.ts` and `src/lib/diagnosis/trends.ts`: added explicit `NOTE (T037)`
  code comments at their gating functions stating the window-minimum gates are intentionally
  unrelated to `REPORTING_FLOOR` and must not be "unified" with it, per the taxonomy's own
  distinction between "a leak exists" vs "a leak changed."

Tests touched: `src/lib/diagnosis/rank.test.ts` (two new tests: exactly-2-samples is
ranked+`earlySignal`, single-sample-only lands in `collecting`), `src/features/report/evidenceLine.test.ts`
(new `earlySignalLabel` describe block + updated `Leak` literals for the new required fields),
`src/features/report/index.test.tsx` (renamed/rewrote the old "top-3 cap" test to assert all 4
ranked leaks now render including the former 4th-place `conversion-failure`; added a new test for
the early-signal badge text), `src/features/report/detail/index.test.tsx` and
`src/features/report/detail/evidence.test.ts` (updated their local `Leak`-literal factories with
the new required fields; behavior itself unaffected since detail is per-leak-type and doesn't
touch the ranked/collecting split).

Gate: `npm run check` (typecheck + lint + test) green — 51/51 test files, 506/506 tests (verified
both with the worktree's initially-empty `node_modules`, where 2 pre-existing unrelated
`stockfishAssets.test.ts`/`stockfishWorker.test.ts` failures reproduced the exact
"Denied ID .../node_modules/stockfish/..." Vite fs-serve-boundary issue documented in
implementation-notes.md's T006/T008 gotchas, and again after running `npm install` locally in the
worktree, which brought those 2 files green too — 51/51 files, 506/506 tests, fully clean). `npm run
build` also green both times.

Gotcha for the next agent in this worktree: same as T006/T008's documented note — this worktree's
`node_modules` was empty at start; `npm install` fixes the 2 stockfish-related test failures if you
see the "Denied ID" error.

No deviations required an ADR or blocked criterion — the reporting-floor number (2) and the
early-signal/collecting split are exactly what the taxonomy/PRODUCT.md already specify, and
`rank.ts` (not literally named in this task's `## Files`) was edited because it's the only place
that could carry the new `Leak` fields the report screen needs; no other in-progress task claims it
and it's tightly coupled to `leaks.ts`, which is named.
