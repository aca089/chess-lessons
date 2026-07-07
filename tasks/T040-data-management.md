---
id: T040
title: Clear data and start afresh — profile deletion and full reset
phase: 8
status: in-progress
owner: implementer/sonnet/2026-07-07
depends_on: []
---

## Goal
Give the user explicit, safe ways to wipe data: remove one profile, or erase everything and start from a clean onboarding.

## Context
Owner feedback 2026-07-06: "there should be option to clear and start afresh with a new username." ADR-0006 makes profile switching non-destructive; deletion must therefore be an explicit, separate, confirmed action — never a side effect of switching. All data is recomputable from the public API (ADR-0001), so deletion is safe by design; the cost is re-running analysis.

## Acceptance criteria
- [ ] `src/lib/db/`: `deleteProfileData(username)` — removes the profile row, its `leaks` and `drillCards`, and any `games`/`moveEvals`/`analysisState` not referenced by another profile's imported set; clears `activeUsername` if it pointed there. `eraseAllData()` — deletes the whole database and recreates a fresh instance
- [ ] Profile menu gains "Delete this profile…" and "Erase all data…"; both show a confirmation naming exactly what's deleted (username, game count) and warning that re-analysis takes time; no destructive action on a single tap
- [ ] After either action the app lands on onboarding in a working state; a fresh username can be imported immediately (regression-test the Dexie delete→reopen sequence — stale connection handles are the classic bug)
- [ ] Switching profiles remains untouched and non-destructive (ADR-0006); a test asserts deletion of profile A leaves profile B's report identical
- [ ] db-level unit tests for both helpers including the shared-games reference counting; `npm run check` green

## Files
`src/lib/db/**` (deletion helpers + tests), `src/app/ProfileMenu.tsx` (menu items + confirm dialog), `src/features/onboard/**` (post-erase landing already works; verify).

## Out of scope
Export/backup before delete (nice-to-have, not asked); sync UI (T041 — also edits ProfileMenu, hence T041 depends on this task).
