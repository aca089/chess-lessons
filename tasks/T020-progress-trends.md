---
id: T020
title: Leak trends over time
phase: 6
status: done
owner: "implementer/sonnet/2026-07-06"
depends_on: [T012, T018]
---

## Goal
Show whether leaks are actually closing: per-leak rate trends over rolling game windows.

## Context
Product principle: measure inputs (leak rates), not Elo. Reuse `computeDeltas` window math from T018 generalized to a series: leak-event rate per 10 games across the full history. Keep visualization simple — a small sparkline/bar per leak on the report screen or a dedicated trends section; no charting library beyond a hand-rolled SVG sparkline (no new deps without ADR).

## Acceptance criteria
- [x] `computeTrend(events, leakType, bucketSize=10) → { bucketStartDate, rate }[]`, unit-tested
- [x] Each reported leak shows its trend with direction annotation ("improving", "steady", "worsening") using the same window logic as deltas
- [x] Trends suppressed until ≥3 buckets of data ("keep playing — trends unlock at 30 games")
- [x] Rendered accessibly (values available as text, not color-only)
- [x] Works at 375px; `npm run check` green

## Files
`src/lib/diagnosis/trends.ts`, `src/features/report/trends/**`.

## Out of scope
Elo tracking, per-opening trend drill-downs, export.

## Completion notes

Built:
- `src/lib/diagnosis/trends.ts` — `computeTrend(games: GameLeakInput[], leakType, bucketSize=10) ->
  TrendBucket[]`: sorts games newest-first, takes as many complete non-overlapping trailing
  buckets of `bucketSize` games as the history supports (dropping any incomplete oldest
  remainder), runs `detectLeaks` per bucket, and returns `{ bucketStartDate, rate }` oldest-first
  (chronological reading/charting order). `rate` uses the same events-per-game (leaks 1-4) vs
  games-affected-per-game (leaks 5-8) split `deltas.ts` established, duplicated locally per that
  module's own precedent (its sample-unit rule is a private, unexported helper). Also exports
  `trendDirection(buckets) -> 'improving'|'steady'|'worsening'|undefined` (undefined below
  `MIN_TREND_BUCKETS = 3`), comparing the oldest vs newest bucket's rate with the same 5%
  steady-noise threshold `deltas.ts` uses. The task's own AC signature reads
  `computeTrend(events, ...)`; `events` here is really the same `GameLeakInput[]` game-list shape
  `computeDeltas(games, ...)` takes (per the task's "reuse computeDeltas window math" instruction) —
  no independent `ErrorEvent[]`-shaped entry point existed to build a per-game rate from otherwise.
- `src/features/report/trends/useLeakTrends.ts` — UI-lifecycle hook (kept out of `src/lib`, same
  pattern as `useReport.ts`/`useSyncStatus.ts`): loads the user's full `GameLeakInput[]` history via
  the existing `buildGameLeakInputsForUser` wire and computes one `computeTrend` series per
  requested leak type (the report's top-3 ranked leak types).
- `src/features/report/trends/Sparkline.tsx` — hand-rolled inline SVG polyline (no charting
  library, per the task's Context note and the no-new-deps guardrail), `aria-hidden` +
  `role="presentation"` since every value it plots is also rendered as adjacent text (accessibility
  AC: color/shape alone never carries the only signal).
- `src/features/report/trends/TrendsSection.tsx` — renders one row per unlocked (`>=
  MIN_TREND_BUCKETS`) leak trend: plain-language leak name (via the existing `copyForLeakType`),
  a text direction label ("Improving"/"Steady"/"Worsening"), the latest bucket's rate as a number,
  and the sparkline. Shows "Keep playing — trends unlock at 30 games" (`MIN_TREND_BUCKETS *
  TREND_BUCKET_SIZE`) when no leak has enough buckets yet; renders nothing when there are no
  reported leaks at all (mirrors `CollectingEvidenceSection`'s null-render convention).
- Wired into `src/features/report/index.tsx`: `useLeakTrends` is called unconditionally near the
  top of `ReportScreen` (before the loading/no-profile/not-enough-data early returns) to satisfy
  the Rules of Hooks, then `<TrendsSection trends={trends} />` renders after
  `CollectingEvidenceSection`.

Files touched: `src/lib/diagnosis/trends.ts` (new), `src/lib/diagnosis/trends.test.ts` (new),
`src/lib/diagnosis/index.ts` (added trends export), `src/features/report/trends/useLeakTrends.ts`
(new), `src/features/report/trends/useLeakTrends.test.tsx` (new),
`src/features/report/trends/Sparkline.tsx` (new), `src/features/report/trends/TrendsSection.tsx`
(new), `src/features/report/trends/TrendsSection.test.tsx` (new), `src/features/report/index.tsx`
(wired trends hook + section; updated the module doc comment that previously said "trends are
T020's").

Gotchas / notes for future agents:
- No new deviation entries needed — the "events vs games" signature reading above is a direct,
  spec-faithful application of the task's own "reuse computeDeltas window math" instruction, not an
  ambiguity resolution.
- This worktree's `node_modules` was empty at task start (same recurring worktree artifact other
  tasks have logged); ran `npm install` locally before the gate.
- `trends.ts` duplicates `deltas.ts`'s (itself a duplicate of `leaks.ts`'s private) events-vs-games
  sample-unit rule (`>= 5` on the base leak number) a third time. If a future task ever moves that
  boundary or exports the original from `leaks.ts`, all three call sites (`leaks.ts`, `deltas.ts`,
  `trends.ts`) need updating together.

Gate: `npm run check` (typecheck + lint + test) — all green: 40 test files, 441 tests passed, 0
failures. `npm run build` — succeeds (pre-existing >500kB chunk-size warning from the Stockfish WASM
bundle, not new).
