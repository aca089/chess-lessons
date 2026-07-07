---
id: T040
title: Clear data and start afresh — profile deletion and full reset
phase: 8
status: done
owner: implementer/sonnet/2026-07-07
depends_on: []
---

## Goal
Give the user explicit, safe ways to wipe data: remove one profile, or erase everything and start from a clean onboarding.

## Context
Owner feedback 2026-07-06: "there should be option to clear and start afresh with a new username." ADR-0006 makes profile switching non-destructive; deletion must therefore be an explicit, separate, confirmed action — never a side effect of switching. All data is recomputable from the public API (ADR-0001), so deletion is safe by design; the cost is re-running analysis.

## Acceptance criteria
- [x] `src/lib/db/`: `deleteProfileData(username)` — removes the profile row, its `leaks` and `drillCards`, and any `games`/`moveEvals`/`analysisState` not referenced by another profile's imported set; clears `activeUsername` if it pointed there. `eraseAllData()` — deletes the whole database and recreates a fresh instance
- [x] Profile menu gains "Delete this profile…" and "Erase all data…"; both show a confirmation naming exactly what's deleted (username, game count) and warning that re-analysis takes time; no destructive action on a single tap
- [x] After either action the app lands on onboarding in a working state; a fresh username can be imported immediately (regression-test the Dexie delete→reopen sequence — stale connection handles are the classic bug)
- [x] Switching profiles remains untouched and non-destructive (ADR-0006); a test asserts deletion of profile A leaves profile B's report identical
- [x] db-level unit tests for both helpers including the shared-games reference counting; `npm run check` green

## Files
`src/lib/db/**` (deletion helpers + tests), `src/app/ProfileMenu.tsx` (menu items + confirm dialog), `src/features/onboard/**` (post-erase landing already works; verify).

## Out of scope
Export/backup before delete (nice-to-have, not asked); sync UI (T041 — also edits ProfileMenu, hence T041 depends on this task).

## Completion notes

Built `src/lib/db/dataManagement.ts`:
- `previewProfileDeletion(db, username)` — non-mutating summary (`gameCount`,
  `exclusiveGameCount`) used by the confirmation dialog copy.
- `deleteProfileData(db, username)` — case-insensitive-username reference
  counting across `db.profiles` (a game is "shared" if another local profile
  also played white/black in it, matched case-insensitively since chess.com
  canonical casing should already agree but the comparison is defensive);
  deletes `games`/`moveEvals`/`analysisState` only for games with zero
  remaining referencing profiles, always deletes the profile's own
  `leaks`/`drillCards`/`profiles` row, and clears `meta.activeUsername` only
  if it pointed at the deleted username. Wrapped in a single Dexie
  transaction across all seven tables it touches.
- `eraseAllData(db)` — closes the connection, `Dexie.delete()`s the whole
  database, then creates and opens a fresh instance under the same name and
  returns it. Callers must swap every reference to the shared singleton.

Changed `src/lib/db/index.ts`'s exported `db` from `const` to a reassignable
`let`, plus a new `setSharedDatabase(next)` used only by the erase-all-data
flow — ESM named imports are live bindings, so every existing
`import { db } from '../lib/db'` call site picks up the swap automatically
without other files needing to change.

`src/app/ProfileMenu.tsx`: added "Delete this profile…" and "Erase all
data…" menu items below a divider, each opening a modal confirmation dialog
(`role="dialog" aria-modal="true"`) rather than acting immediately — the
dialog names the username and exact game count (distinguishing "N games will
actually be deleted" vs. "all games are shared and will be kept" when
`exclusiveGameCount` is 0) and warns that re-analysis takes time. Confirm
button is the only thing that calls `deleteProfileData`/`eraseAllData`;
Cancel is disabled only while a delete/erase is in flight (`busy`). Both
flows finish by clearing the Zustand username and navigating to `/`, which
`RootRoute` already renders as `OnboardScreen` for a null username — no
changes were needed in `src/features/onboard/**` since T035's redesign
already made onboarding a pure entry state driven off the store, not a
one-time redirect.

Files touched: `src/lib/db/dataManagement.ts` (new), `src/lib/db/dataManagement.test.ts`
(new, 10 tests), `src/lib/db/index.ts` (barrel export + mutable `db`),
`src/app/ProfileMenu.tsx`, `src/app/ProfileMenu.test.tsx` (new, 4 tests).

Gotcha for the next agent: this worktree's own `node_modules` was empty on
start (0 entries) — same pre-existing issue logged for T006/T008/T014 in
implementation-notes.md. Ran `npm install` locally in the worktree before the
gate; if you land in a fresh worktree and see `stockfishAssets.test.ts`/
`stockfishWorker.test.ts` fail with "Denied ID .../node_modules/stockfish/...",
this is the cause, not a code regression.

`npm run check`: typecheck clean, lint clean, 53 test files / 515 tests
passed. `npm run build`: clean (pre-existing >500kB chunk-size warning only,
unrelated to this task).
