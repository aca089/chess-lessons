---
id: T041
title: First-class sync button with visible status
phase: 8
status: done
owner: implementer/sonnet/2026-07-07
depends_on: [T040]
---

## Goal
Make "sync new games" an obvious, always-available action with visible feedback — not a hidden menu item or an invisible on-mount side effect.

## Context
Owner feedback 2026-07-06: "should have a sync button to sync new games." The plumbing exists — `syncUser` (T018), sync-on-mount + status on the report screen, and a fire-and-forget "Re-sync" in the profile menu (T035) whose lack of feedback is exactly the problem (its own completion notes flagged this follow-up). This task unifies sync into one shared state consumed everywhere.

## Acceptance criteria
- [x] One sync state slice (Zustand) owning: in-flight flag, lastSyncAt, last result (N new games / error), with an in-flight guard so button-click and report-mount syncs can't run concurrently
- [x] Visible sync control in the app shell: desktop sidebar and mobile top bar — icon button with spinner while syncing, "Last synced X ago" nearby (or in the profile block), result feedback ("3 new games — analyzing" linking to /analyze, or "You're up to date"), errors human-readable with retry
- [x] Report screen's sync status (T018) consumes the same slice — one source of truth, no duplicated banners; profile-menu "Re-sync" replaced by/pointing to the same action
- [x] New games auto-queue for analysis (existing pipeline behavior, verify the link works from the button path)
- [x] Tests: slice logic incl. in-flight guard and error state; hook-level test that mount-sync and manual sync share state; `npm run check` green

## Files
`src/app/**` (sync control, store slice, ProfileMenu touch-up), `src/features/report/**` (consume shared slice; retire local duplication), `src/lib/sync.ts` (only if a guard hook is needed).

## Out of scope
Background/periodic sync (ADR-0001 boundary); pull-to-refresh gestures.

## Completion notes

Built a single shared sync slice in `src/app/store.ts` (`SyncSlice`): `syncing`,
`lastSyncAt`, `newGamesCount`, `syncError`, plus two actions:
- `runSync(db, username)` — the in-flight guard (`if (get().syncing) return`)
  makes concurrent calls from different components a same-tick no-op; wraps
  `syncUser` (T018, unchanged) and writes the result/error back to the slice.
- `hydrateLastSyncAt(db, username)` — seeds `lastSyncAt` from the persisted
  profile without touching `syncing`, and never clobbers a value already set
  this session (`prev.lastSyncAt ?? profile?.lastSyncAt`), so a later stale
  hydrate call can't overwrite a fresher in-session sync result.

`src/app/useSyncControl.ts` — thin mount-lifecycle hook: on username change,
hydrates `lastSyncAt` then runs one sync for that username this session (a
`useRef` guard, `mountSyncedFor`, prevents a second component mounting for the
same username from re-triggering the once-per-session mount sync — the
slice's own in-flight guard only stops *concurrent* runs, not a second
sequential one after the first finishes). Exposes `refresh()` for manual
button-click syncs, calling the same `runSync` action.

`src/app/SyncControl.tsx` — presentational component, two variants: `icon`
(mobile top bar, compact button + spinner) and `block` (desktop sidebar,
status line + button + result feedback). Renders "Last synced Xm ago" /
"Syncing…" / "Couldn't sync" + inline retry / "N new games — analyzing"
(links to `/analyze`) / "You're up to date". Wired into `AppLayout.tsx`
next to `ProfileMenu` in both the sidebar and the mobile top bar.

`src/app/ProfileMenu.tsx` — removed the old fire-and-forget "Re-sync" menu
item and its local `syncing` state entirely (replaced by the always-visible
`SyncControl` now rendered alongside the menu trigger in `AppLayout`), per
the AC's "replaced by/pointing to the same action."

`src/features/report/useSyncStatus.ts` — rewritten to read the shared store
slice instead of keeping its own `syncing`/`lastSyncAt`/`newGamesCount`/`error`
state; it no longer runs its own mount-sync (that's `useSyncControl`'s job,
mounted once in the shell) — it only loads the trailing-window leak-rate
deltas whenever the shared `syncing` flag transitions true→false, plus an
initial load on mount so a screen that mounts after the shell already synced
still gets its deltas without waiting for another sync. `refresh()` now calls
the shared `runSync` action directly.

`src/features/report/SyncStatus.tsx` — trimmed to just the deltas panel plus
an error line; the status text ("Last synced…") and refresh button that used
to live here were dropped to avoid the duplicated-banner the AC explicitly
warns against, since the always-visible shell `SyncControl` already shows
that state everywhere, including on the report screen itself.

New-games auto-queue verified via existing behavior: `syncUser` (T018,
untouched) leaves new games in `analysisState` limbo (no row = pending), and
`AnalysisPipeline.analyzeAll` already prioritizes them newest-first — this
task only had to confirm the button-triggered path calls the identical
`runSync` → `syncUser` function the mount path always used, which it does
(same action, both `useSyncControl`'s mount effect and its `refresh()` call
`useAppStore.getState().runSync`).

Tests added/changed:
- `src/app/store.test.ts` (new, 5 tests) — slice logic: in-flight guard,
  success/error paths, error-clearing on a later success, and
  `hydrateLastSyncAt`'s "don't clobber a fresher in-session value" rule.
- `src/app/useSyncControl.test.tsx` (new, 2 tests) — hook-level: two
  consumers mounted for the same username only trigger one `syncUser` call
  and both observe the same result; a manual refresh from one consumer is
  visible to the other (the "mount-sync and manual sync share state" AC).
- `src/features/report/useSyncStatus.test.tsx` — rewritten to drive the
  shared store directly (simulating what the shell's `SyncControl` does)
  rather than mocking a local effect; confirms deltas load once a sync
  (from any surface) completes and `refresh()` invokes the shared action.
- `src/features/report/SyncStatus.test.tsx` — updated for the trimmed,
  deltas-only component (removed assertions on the status text/refresh
  button now owned by `SyncControl`).
- `src/app/AppLayout.test.tsx` — added a test asserting a sync-labeled
  button renders in both the mobile and desktop layouts once a profile is
  active (mocks `syncUser` to avoid a real network call).

Files touched: `src/app/store.ts`, `src/app/SyncControl.tsx` (new),
`src/app/useSyncControl.ts` (new), `src/app/store.test.ts` (new),
`src/app/useSyncControl.test.tsx` (new), `src/app/AppLayout.tsx`,
`src/app/AppLayout.test.tsx`, `src/app/ProfileMenu.tsx`,
`src/features/report/useSyncStatus.ts`, `src/features/report/useSyncStatus.test.tsx`,
`src/features/report/SyncStatus.tsx`, `src/features/report/SyncStatus.test.tsx`.

Gotcha for the next agent: this worktree's `node_modules` was empty on start
(same recurring issue logged for T006/T008/T014/T040) — ran `npm install`
locally before the gate. Also hit one flaky full-suite-only failure
(`ResizeObserver is not defined` in an unrelated `Board.tsx`-mounting test,
`src/features/report/detail/index.test.tsx`) — logged in
`implementation-notes.md`'s Gotchas section; confirmed environmental via a
clean immediate re-run (58/58 files, 551/551 tests).

`npm run check`: typecheck clean, lint clean, 58 test files / 551 tests
passed (on the clean run). `npm run build`: clean (pre-existing >500kB
chunk-size warning only, unrelated to this task).
