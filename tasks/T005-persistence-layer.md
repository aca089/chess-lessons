---
id: T005
title: IndexedDB persistence layer
phase: 1
status: done
owner: "implementer/sonnet/2026-07-04"
depends_on: [T001]
---

## Goal
Dexie schema and typed accessors for all tables, enforcing the source-of-truth vs derived-data invariant.

## Context
Tables and key shapes are specified in docs/ARCHITECTURE.md (`games`, `moveEvals`, `analysisState`, `leaks`, `drillCards`, `meta`). Everything derived must be recomputable: expose `clearDerived()` that wipes `leaks` (and only that).

## Acceptance criteria
- [x] `src/lib/db/`: Dexie database with all tables per ARCHITECTURE.md (including `profiles` and singleton `meta.activeUsername`), compound key `[gameId+ply]` on `moveEvals`, index on `drillCards.srs.dueAt`
- [x] Player-scoped tables (`leaks`, `drillCards`) carry `username` and all their accessors filter by it; `games`/`moveEvals` are player-agnostic per ADR-0006
- [x] Profile accessors: get/set `activeUsername`, upsert profile; switching profiles must not delete or mutate another profile's data (tested)
- [x] Typed accessors: bulk upsert games (dedupe by uuid), get/put evals per game, analysis-state transitions, `clearDerived(username)` (wipes only that profile's leaks)
- [x] Schema version 1 with a documented migration pattern for future versions
- [x] Unit tests via fake-indexeddb: round-trip each table, dedupe behavior, clearDerived leaves games/evals intact

## Files
`src/lib/db/**`.

## Out of scope
Any business logic; sync logic (T018).

## Completion notes

Built the full Dexie persistence layer under `src/lib/db/`:

- `types.ts` — shared TypeScript interfaces for every table row (`GameRecord`, `MoveEval`, `AnalysisStateRecord`, `LeakRecord`, `DrillCard`, `ProfileRecord`, `MetaRecord`), matching the shapes described in `docs/ARCHITECTURE.md`. These are local to the db layer; T004 (pgn parser) and T008 (analysis pipeline) own the logic that produces the `GameRecord`/`MoveEval` values and can adapt to or extend these types.
- `schema.ts` — `ChessLeakDatabase` (Dexie subclass) with version-1 schema: `games` (pk `id`), `moveEvals` (compound pk `[gameId+ply]`, indexed on `gameId`), `analysisState` (pk `gameId`, indexed on `status`), `leaks` (pk `id` = `${username}:${leakType}`, indexed on `username` and `[username+leakType]`), `drillCards` (pk `id`, indexed on `username`, `gameId`, `srs.dueAt`), `profiles` (pk `username`), `meta` (pk `id`, singleton row `id: 'singleton'`). A comment documents the migration pattern: never mutate a shipped version block, add `this.version(N).stores({...})` (+ `.upgrade()` if reshaping) for future changes.
- `games.ts`, `moveEvals.ts`, `analysisState.ts`, `leaks.ts`, `drillCards.ts`, `profiles.ts` — typed accessors per table.
  - `upsertGames` dedupes an incoming batch by `id` before `bulkPut` (last-in-batch wins) and is idempotent across repeated calls (chess.com incremental sync will call this with overlapping months).
  - `putMoveEval` enforces "deep overwrites shallow, never the reverse": a `shallow` write is dropped if a `deep` row already exists for that `(gameId, ply)`.
  - `leaks`/`drillCards` accessors all take/filter by `username`; `clearDerived(db, username)` only deletes that user's `leaks` rows — verified by a test that also asserts `games`/`moveEvals` and the other profile's `leaks` are untouched.
  - `profiles.ts` upsert merges into any existing row (doesn't clobber unspecified fields); `setActiveUsername` only writes the `meta` singleton, never touches `profiles` rows — verified by a test that switches active profile and checks both profiles' data is unchanged.
- `index.ts` — barrel export plus a default shared `db` instance (`createDatabase()`) for app code; tests construct their own isolated instances via `createDatabase(name)` with a random name per test.
- `schema.test.ts` — 18 unit tests using `fake-indexeddb/auto`, covering: round-trip for every table, dedupe-by-uuid on games (including idempotent re-import), shallow/deep eval precedence in both write orders, analysis-state transitions and status queries, leak scoping across usernames, `clearDerived` leaving source-of-truth tables and other profiles' leaks intact, drill-card round-trip and the `srs.dueAt` due-query scoped by username, and active-profile switching not mutating other profiles.

Dependencies added (both sanctioned): `dexie` (already named in ADR-0002) as a runtime dependency; `fake-indexeddb` as a devDependency for IndexedDB-backed unit tests (standard pairing for testing Dexie code, no ADR needed — it's test tooling, not part of the shipped app).

Gate: `npm run check` (typecheck + lint + test) and `npm run build` both pass.

No deviations from the spec were needed.
