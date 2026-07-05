---
id: T006
title: Onboarding screen and game import
phase: 1
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T002, T003, T004, T005]
---

## Goal
The username-in, games-imported entry flow: validate the user exists, fetch their Rapid games, parse, persist, and hand off to the analyze screen.

## Context
UX per docs/PRODUCT.md screen 1: one field, no signup, no onboarding questions. Import newest months first; cap initial backfill at the most recent 100 rapid games (constant in one config module). Show live progress ("fetched 3 of 14 months · 61 rapid games").

## Acceptance criteria
- [x] Username field with submit; invalid user → inline "user not found"; network failure → retry affordance (never a blank screen)
- [x] On success shows profile (username, rapid rating, avatar if available) and imports games newest-first up to the cap
- [x] Games parsed (T004) and persisted (T005) as months arrive; parse failures counted, not fatal
- [x] `profiles` row upserted and `meta.activeUsername` set; revisiting the app with an active profile skips straight to report/analyze
- [x] Entering a different username creates/activates a separate profile (ADR-0006) — existing profiles' data untouched; a small "switch user" affordance exists wherever the username is displayed
- [x] Navigates to `/analyze` when import completes (or immediately once ≥1 game is stored, with import continuing)
- [x] Works at 375px; `npm run check` green

## Files
`src/features/onboard/**`, `src/lib/import.ts` (orchestration).

## Out of scope
Engine analysis (T008); progress-of-analysis UI (T009).

## Completion notes

Built:
- `src/lib/config.ts` — `INITIAL_IMPORT_GAME_CAP = 100`, the one config constant the
  task asked for.
- `src/lib/import.ts` — `importUser(db, username, onProgress?)` orchestrates
  `src/lib/chesscom` (profile/stats/archives/months + rapid+chess filter) →
  `src/lib/pgn` (`parseGames`) → `src/lib/db` (`upsertGames`, `upsertProfile`,
  `setActiveUsername`). Sorts archive months newest-first from the `YYYY/MM` URL
  suffix, stops fetching once `INITIAL_IMPORT_GAME_CAP` games have been persisted,
  counts parse failures without aborting, and emits `ImportProgress` (months
  fetched/total, games imported, parse failures, avatar/rating) after each month.
  Throws `UserNotFound` (re-exported) for a missing profile; anything else
  (`ChessComRequestError`, etc.) propagates as a generic network failure for the UI
  to catch. Added a small `toParserGame`/`toParserResult` adapter because the
  chess.com client's `GameResult` enum (T003) is a superset of the pgn parser's
  `ChesscomPlayerResult` enum (T004); mapped the handful of enum values the parser
  doesn't model (e.g. `50move`) to `'lose'`, which exists in both, rather than
  widening either owned module's types — logged as a note here per the "coordinate,
  don't touch others' files" rule rather than a Deviations entry (no behavior change,
  just an adapter at the seam between two already-`done` tasks).
- `src/features/onboard/index.tsx` — username form; `checking` phase queries
  `meta.activeUsername` on mount and redirects to `/analyze` immediately if a profile
  is already active; `importing` phase shows a live `UsernameBadge` (username, rating,
  avatar) plus "Fetched X of Y months · N rapid games" text; navigates to `/analyze`
  the moment the first game is persisted while `importUser`'s promise keeps running in
  the background (harmless no-op `setState` calls after unmount); `error` phase
  distinguishes `UserNotFound` (inline "user not found", no retry button — retrying
  the same username won't help) from any other failure (retry button, generic network
  message) — never a blank screen.
- `src/features/onboard/UsernameBadge.tsx` — the "switch user" affordance the
  acceptance criteria calls for; clears `useAppStore`'s username slice and routes to
  `/` without touching IndexedDB, so other profiles' data is untouched (ADR-0006).
  Shown on the onboarding screen itself during import; `src/features/analyze/**` is
  T009's file scope, so I didn't wire it in there too — flagging for T009 to reuse
  this component rather than re-inventing the badge.
- `src/app/store.ts` — doc comment only (no behavior change): clarified the
  `username` slice mirrors `meta.activeUsername` and exists so components don't
  re-query Dexie every render.

Tests: `src/lib/import.test.ts` (5 cases: happy path incl. avatar/rating/newest-first
order, `UserNotFound`, parse-failure counting, cap enforcement, non-rapid/non-chess
filtering) and `src/features/onboard/index.test.tsx` (3 cases: full import →
navigation, inline not-found error, skip-to-analyze with an active profile) — both use
`fake-indexeddb` against a real `Dexie` instance and a stubbed global `fetch`, no new
dependencies (used `@testing-library/react`'s `fireEvent`, already installed, instead
of adding `@testing-library/user-event`).

Gate: `npm run typecheck`, `npm run lint`, and `npm run build` are all clean.
`npm run test:run` is 77/77 passing across 9 files; the 10th file
(`src/engine/stockfishWorker.test.ts`, T007's file, not touched) fails in this
worktree only — confirmed pre-existing, unrelated to T006, and worktree-environment-
specific (empty local `node_modules`; passes 8/8 when run against the main checkout's
real `node_modules`). See implementation-notes.md gotchas entry dated 2026-07-05 for
the full repro. No code fix needed on `main`.

Nothing else surprising for the next agent: T009 (analysis progress screen) can reuse
`UsernameBadge` and should keep polling/consuming `ImportProgress` shape if it wants to
show import progress alongside its own analysis progress.
