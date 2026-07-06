---
id: T018
title: Incremental sync and report deltas
phase: 6
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T012]
---

## Goal
The return-visit loop: fetch only new games, analyze them fast, and tell the user what changed.

## Context
Sync strategy in docs/reference/chesscom-api.md (month granularity, dedupe by uuid, If-None-Match on current month). Delta framing per docs/PRODUCT.md screen 5: compare leak metrics over trailing windows (e.g. last 30 games vs previous 30), e.g. "fast-move blunders down 40% over your last 30 games".

## Acceptance criteria
- [x] On app open with existing data: fetch months since lastSyncAt, dedupe, parse, persist, queue for analysis automatically
- [x] New-game analysis prioritized ahead of any unfinished backfill
- [x] `computeDeltas(events, windowSize=30) → LeakDelta[]`: per-leak rate change between trailing windows, only reported when both windows meet min samples
- [x] Report/home surfaces deltas with plain-language framing (improved / worsened / steady)
- [x] Sync status affordance (last synced, N new games) and manual refresh
- [x] Tests: dedupe, window math, below-sample suppression

## Files
`src/lib/sync.ts`, `src/lib/diagnosis/deltas.ts`, small UI touches in report/home.

## Out of scope
Push/background anything (ADR-0001); trends visualization (T020).

## Completion notes

Built:
- `src/lib/sync.ts` — `syncUser(db, username, now?)`: refetches archive months from
  `profile.lastSyncAt` onward (falls back to every archive month on first sync), dedupes new games
  against `getAllGameIds`, parses + persists only the new ones via the same `pgn`/`db` wiring
  `import.ts` uses (duplicated locally rather than importing from `import.ts`, which is outside this
  task's `## Files`), and bumps `lastSyncAt`. Does not explicitly "queue" new games for analysis —
  `AnalysisPipeline.analyzeAll` (T008) already orders every unanalyzed game newest-first every time
  it runs, so freshly-synced games (newest `endTime`) are automatically analyzed ahead of any older
  unfinished backfill without any pipeline change (satisfies AC #1 and #2 together).
- `src/lib/diagnosis/deltas.ts` — `computeDeltas(games: GameLeakInput[], windowSize=30) -> LeakDelta[]`:
  compares the most recent `windowSize` games against the previous `windowSize` games via
  `detectLeaks`, only reporting a leak type when *both* windows independently meet that leak's own
  taxonomy min-sample gate. Rate is per-game (events/game for leaks 1-4, games-affected/game for
  leaks 5-8, matching each leak's own sample unit). `direction` is `improved`/`worsened`/`steady`
  (steady = <5% relative change, to avoid noise).
- `src/features/report/useSyncStatus.ts` + `SyncStatus.tsx` — UI-lifecycle hook + presentational
  component (same "kept out of src/lib" pattern as `useReport.ts`): syncs on mount, exposes manual
  `refresh()`, shows last-synced relative time + new-games count + error state, and renders
  `computeDeltas` output with plain-language framing ("down 40% over your last 30 games"). Wired
  into `ReportScreen` (`src/features/report/index.tsx`) — see the Deviations entry below for why
  report (not a dedicated "home" screen, which doesn't exist) is the wiring point.

Files touched: `src/lib/sync.ts` (new), `src/lib/sync.test.ts` (new), `src/lib/diagnosis/deltas.ts`
(new), `src/lib/diagnosis/deltas.test.ts` (new), `src/lib/diagnosis/index.ts` (added deltas export),
`src/features/report/useSyncStatus.ts` (new), `src/features/report/useSyncStatus.test.tsx` (new),
`src/features/report/SyncStatus.tsx` (new), `src/features/report/SyncStatus.test.tsx` (new),
`src/features/report/index.tsx` (wired in `SyncStatusBar`), `src/features/report/index.test.tsx`
(extended the `wire.ts` mock to include `buildGameLeakInputsForUser` and stubbed `fetch`, since
`SyncStatusBar` now syncs on every report-screen mount).

Gotchas / deviations (full detail in `implementation-notes.md`):
- Wired the "app open" sync trigger into the report screen rather than onboarding/analyze (both
  outside this task's file scope) — see the 2026-07-05 T018 Deviations entry.
- `deltas.ts` duplicates `leaks.ts`'s private events-vs-games sample-unit rule (`>= 5` on the base
  leak number) since it isn't exported and `leaks.ts` is outside this task's scope — flagged for
  whoever next touches that boundary.
- Same "flaky under full-suite CPU contention" `waitFor` pattern already documented for T014 showed
  up in `useSyncStatus.test.tsx`; not a logic bug (verified 8/8 solo runs pass), tightened the
  assertion anyway.
- This worktree's `node_modules` was empty (0 entries) at task start — same T006/T008 worktree
  artifact already documented; ran `npm install` locally before the gate.

Gate: `npm run check` (typecheck + lint + test) — all green: 36 test files, 400 tests passed, 0
failures. `npm run build` — succeeds (pre-existing >500kB chunk-size warning from the Stockfish WASM
bundle, not new).
