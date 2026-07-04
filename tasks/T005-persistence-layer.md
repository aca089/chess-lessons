---
id: T005
title: IndexedDB persistence layer
phase: 1
status: in-progress
owner: "implementer/sonnet/2026-07-04"
depends_on: [T001]
---

## Goal
Dexie schema and typed accessors for all tables, enforcing the source-of-truth vs derived-data invariant.

## Context
Tables and key shapes are specified in docs/ARCHITECTURE.md (`games`, `moveEvals`, `analysisState`, `leaks`, `drillCards`, `meta`). Everything derived must be recomputable: expose `clearDerived()` that wipes `leaks` (and only that).

## Acceptance criteria
- [ ] `src/lib/db/`: Dexie database with all tables per ARCHITECTURE.md (including `profiles` and singleton `meta.activeUsername`), compound key `[gameId+ply]` on `moveEvals`, index on `drillCards.srs.dueAt`
- [ ] Player-scoped tables (`leaks`, `drillCards`) carry `username` and all their accessors filter by it; `games`/`moveEvals` are player-agnostic per ADR-0006
- [ ] Profile accessors: get/set `activeUsername`, upsert profile; switching profiles must not delete or mutate another profile's data (tested)
- [ ] Typed accessors: bulk upsert games (dedupe by uuid), get/put evals per game, analysis-state transitions, `clearDerived(username)` (wipes only that profile's leaks)
- [ ] Schema version 1 with a documented migration pattern for future versions
- [ ] Unit tests via fake-indexeddb: round-trip each table, dedupe behavior, clearDerived leaves games/evals intact

## Files
`src/lib/db/**`.

## Out of scope
Any business logic; sync logic (T018).
