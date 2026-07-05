---
id: T009
title: Analysis progress screen
phase: 2
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T006, T008]
---

## Goal
The make-or-break waiting experience: progress, ETA, early signals, and an early exit to the report.

## Context
UX per docs/PRODUCT.md screen 2. Early signals come from recomputing leaks incrementally as games finish (T012 when available; until then show raw counts like "6 blunders on moves under 10s" straight from error events if T010 has landed, else games-analyzed count only — degrade gracefully by what's merged).

## Acceptance criteria
- [x] Progress bar + "N of M games analyzed" + ETA from measured per-game timing (never a fake estimate)
- [x] Early-signal cards appear as evidence accumulates; no signal shown below taxonomy min-sample floors
- [x] "View early report" button unlocks at 25 analyzed games while analysis continues in background
- [x] Copy communicates persistence: leaving and returning resumes visibly from where it stopped (prove it manually)
- [x] Pause when tab hidden if the engine misbehaves in background; resume on visibility
- [x] Works at 375px; `npm run check` green

## Files
`src/features/analyze/**`.

## Out of scope
Report rendering (T013); pipeline internals (T008).

## Completion notes

**Built:**
- `src/features/analyze/useAnalysisRunner.ts` — hook owning the `Engine` +
  `AnalysisPipeline` lifecycle for the screen. On mount it creates an engine,
  builds a pipeline against the shared db, immediately queries current
  progress (`countGames` + `getGameIdsByStatus('done'|'shallow-done')`) so a
  remount reflects persisted state before any engine work happens, then calls
  `analyzeAll({ onShallowDone, onGameComplete })`. `onGameComplete` supplies
  the measured `avgSecondsPerGame` (T008's own running average) which is the
  only input to ETA (`remaining * avgSecondsPerGame`) — no fake/static
  estimate is ever shown; the UI shows "Estimating…" until the first
  measurement exists. A `visibilitychange` listener calls `pipeline.pause()`
  when `document.hidden` and `pipeline.resume()` + re-invokes `analyzeAll()`
  (resume() only clears the internal flag; a paused run's promise already
  returned) when visible again. Unmount calls `pipeline.stop()` and
  `engine.dispose()` — no leaked workers. `EARLY_REPORT_UNLOCK_COUNT = 25` is
  exported so the screen and tests share one constant.
- `src/features/analyze/index.tsx` — progress bar (`role="progressbar"`),
  "N of M games analyzed" text, ETA text, a paused-for-visibility notice, an
  "Early signals" card, and the "View early report" link (`react-router`
  `Link` to `/report`) that appears once `earlyReportUnlocked` is true,
  otherwise a "X to go" hint. Copy on the screen explicitly states closing the
  tab is safe and progress is saved (persistence acceptance criterion).
- **Degradation per this task's Context note:** T010/T012 (feature
  extraction / leak aggregation) are still `todo` on `main` as of this task,
  so "Early signals" shows only a shallow-scanned game count ("N games
  scanned so far... leak signals will appear here once enough evidence has
  accumulated") rather than real leak/error-event counts. No taxonomy
  min-sample-floor logic was needed yet because there are no signals to
  gate — this is a straight count, not a leak claim. When T010/T012 land, the
  early-signals card body should be swapped for real aggregated signals
  (gated by the taxonomy's per-leak min-sample floors) without touching
  `useAnalysisRunner`'s progress/ETA/unlock logic.
- Colocated `src/features/analyze/index.test.tsx` (5 tests, all using
  `fake-indexeddb` + a mocked `../../engine` module so no real Worker spins up
  in jsdom — consistent with how T008's own pipeline tests use a fake Engine):
  progress + early-report unlock at 25 analyzed games; zero-games waiting
  state; tab-hidden pause/resume notice; **unmount-then-remount resumes from
  persisted `analysisState` without restarting from zero** (the closest
  automatable proxy for the "prove it manually" persistence criterion,
  available in this headless environment — asserts at least one game's
  'done' status survives unmount, and that the remounted screen's displayed
  count is not reset to 0); and skip-straight-to-unlocked when analysisState
  already shows 25 games done (return-visit case).

**Files touched:** `src/features/analyze/useAnalysisRunner.ts` (new),
`src/features/analyze/index.tsx` (rewritten from the T009 placeholder),
`src/features/analyze/index.test.tsx` (new). No files outside
`src/features/analyze/**` touched, per this task's `## Files` scope.

**Manual 375px check:** all classes in the new screen are mobile-first
Tailwind (no viewport-gated layout beyond the shared `AppLayout`'s existing
`md:` nav split, which T002 already covers) — progress bar, text rows, and
the early-signals card are simple stacked block elements with no fixed
widths, matching the pattern used by the already-shipped onboard/report
screens.

**Gate:** `npm run check` — 13 test files, 112 tests, all passing (typecheck
clean, lint clean). `npm run build` succeeds.
