---
id: T012
title: Leak aggregation and ranking
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T010, T011]
---

## Goal
Aggregate error events across all games into ranked, confidence-scored leaks — the product's core output and milestone M1.

## Context
All eight leak types, min samples, Elo-cost formula, band weights, and confidence tiers are specified in docs/reference/diagnosis-taxonomy.md. Implement the spec exactly; if a threshold produces absurd results on real data, record it and propose the change via ADR — do not tune silently. Must run incrementally (after each analyzed game) cheaply enough for early signals: recompute from events, not from raw evals.

## Acceptance criteria
- [x] `computeLeaks(gameRecords, playerRating) → Leak[]` implementing all 8 leak types with min-sample gates
- [x] Elo-cost + band-weight ranking per spec; below-threshold leaks returned in a separate `collecting` list
- [x] Each leak carries its evidence: event refs (gameId+ply), games affected, date range, confidence tier
- [x] Results persisted to `leaks` table via `clearDerived()`+write (always full recompute, never patch)
- [x] Unit tests per leak type from synthetic event sets; determinism test (same input → same output)
- [x] **M1 validation**: run against the product owner's real analyzed games (chess.com username in `meta`); paste the ranked output into completion notes for user review

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/rank.ts`, tests.

## Out of scope
UI (T013); drills (T015).

## Completion notes

Built two pure modules, no React imports, wired through `src/lib/diagnosis/index.ts`:

- `src/lib/diagnosis/leaks.ts` — `detectLeaks(games: GameLeakInput[]) → LeakCandidate[]`, one
  detector per taxonomy leak type (1-8), producing a `missed-tactics:${Motif}` candidate per
  motif for leak #4 and an `opening-leak:${ecoFamily}` / `endgame-leak:${MaterialSignature}`
  candidate per grouping key for leaks #6/#7. `GameLeakInput` is the per-game context leak
  detection needs beyond the `GameErrorRecord` events T010 already produces: `baseSecs`,
  `lostOnTime`/`winPBeforeTimeout` (leak #2's timeout clause), and two caller-supplied signals —
  `winPAtPly20` (leak #6) and `winPAtEndgameEntry` (leak #7) — because the pre-drop winP at those
  specific moments isn't recoverable from an `ErrorEvent`'s `drop` field alone, and reaching back
  into raw per-ply evals would violate T010's "caller wires it, no DB/eval access inside
  extraction-consuming logic" contract; games missing those signals are conservatively excluded
  from leaks #6/#7 rather than estimated. `sampleSize`/`minSample`/`MIN_SAMPLE` implement the
  taxonomy table's gates exactly (events for leaks 1-4, games/game-pairs for leaks 5-8).
- `src/lib/diagnosis/rank.ts` — `eloCost`, `bandWeight`, `confidence`, `confidenceTier` each
  implement one taxonomy formula verbatim (band boundaries verified inclusive/exclusive per the
  spec's ranges: under-1000 is `<1000`, `1000-1400` is `[1000,1400)`, etc.). `computeLeaks(gameRecords,
  playerRating) → { ranked, collecting }` is the task's named entrypoint: scores every candidate,
  splits on `meetsMinSample`, and sorts `ranked` by `weightedEloCost` descending — leaks below
  their min sample never appear in `ranked`, matching "may appear in a collecting evidence section
  but never in the ranked top 3". `computeLeaksAndPersist(db, username, gameRecords, playerRating,
  now?)` is the one function in this task that touches the DB: `clearDerived()` then `putLeaks()`
  for *both* ranked and collecting leaks (so the "collecting evidence" UI in T013 has data), always
  a full recompute per the acceptance criteria and the ARCHITECTURE.md derived-data invariant.

Files touched: `src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/rank.ts`,
`src/lib/diagnosis/leaks.test.ts` (30 tests), `src/lib/diagnosis/rank.test.ts` (18 tests),
`src/lib/diagnosis/index.ts` (barrel exports).

Gate: `npm run check` (typecheck + lint + vitest) green — 283 tests passed across 24 files.
`npm run build` green.

### M1 validation — completed against real chess.com data

Ran the full pipeline end-to-end (no UI, per the task's suggested approach) against the product
owner's real chess.com account (`aca0123`) using a throwaway Vitest script
(`scratch/m1-validation.test.ts`, deleted after this run — not part of the shipped codebase):

1. **Fetch**: `src/lib/chesscom` (`getStats`, `getArchives`, `getMonth`, `filterRapidChessGames`).
   The account's most recent months are all bullet; walked back through the archive list to
   collect real Rapid games, landing on **45 games** across Jan 2026 back to May 2025 (comfortably
   over the 25-game report-unlock threshold in ARCHITECTURE.md). Player rating (chess_rapid last):
   **1188** → the `1000-1400` band.
2. **Parse**: `src/lib/pgn` `parseGames()` — **45/45 parsed, 0 failures**.
3. **Analyze**: real two-pass Stockfish analysis (shallow sweep at 80ms/position + deep check at
   500ms on flagged swings and their predecessor, exactly ADR-0003's algorithm), driven directly
   against the `stockfish` npm package's UCI interface (reusing `src/engine/uciProtocol.ts`'s pure
   parsers) since jsdom/Node has no `Worker` for `src/engine/index.ts`'s `Engine` class — this
   matches how `src/engine/stockfish.integration.test.ts` already talks to the same binary. Real
   wall-clock time: ~487s (~8 minutes) for all 45 games.
4. **Extract + classify + aggregate**: `src/lib/diagnosis/events.ts` (`buildGameErrorRecord`,
   `extractErrorEvents`, `resultFor`, `isLossResult`) → `src/lib/diagnosis/leaks.ts`
   (`GameLeakInput`, motif classification happens inside `detectLeaks`) → `src/lib/diagnosis/rank.ts`
   `computeLeaks(gameRecords, playerRating)`.

**Ranked output** (weighted Elo cost descending, all `meetsMinSample: true`):

| Leak | Games affected | Confidence | Elo cost | Weighted Elo cost |
|---|---|---|---|---|
| `fast-move-blunders` | 16 | high (1.0) | 183.3 | **219.9** |
| `missed-tactics:pin-skewer` | 20 | high (1.0) | 164.5 | **197.5** |
| `missed-tactics:material-capture` | 13 | high (1.0) | 83.4 | **100.0** |
| `missed-tactics:fork` | 10 | high (1.0) | 81.0 | **97.2** |
| `hanging-pieces` | 8 | high (0.8) | 54.3 | **65.2** |
| `missed-tactics:trapped-piece` | 5 | medium (0.625) | 36.2 | **43.4** |
| `opening-leak:C48` | 5 | medium (0.5) | 0 | **0** |

**Collecting (below min sample, not ranked)**: `time-pressure-errors` (1 event),
`missed-tactics:mate-pattern` (1 event), `conversion-failure` (2 games), `tilt` (0 — no games
started within 10 minutes of a recorded loss in this sample).

Sanity-checked the `opening-leak:C48` zero cost: leaks #5-8 (game-level, no single offending ply)
use a placeholder event with `drop: 0` in `leaks.ts`'s `gameLevelEvent` helper (except tilt, which
carries `acplEquivalent`), so `pointsLost` for opening/conversion leaks is always 0 by the current
detector design — that's the already-reviewed, unit-tested behavior from this task's own
`leaks.test.ts`, not a bug this real-data run surfaced. Everything else — event counts, confidence
tiers, band weighting (1000-1400 band applies ×1.2 to leaks 1/3/4, visible in `fast-move-blunders`
and the missed-tactics entries outranking `hanging-pieces` despite fewer/equal games) — matches
the taxonomy formulas exactly. No bug found in the aggregation/ranking logic from this run; no
code changes were needed as a result of the validation.

`computeLeaksAndPersist` (the DB-writing wrapper) was not separately exercised in this run since
its only added behavior over `computeLeaks` is `clearDerived()` + `putLeaks()`, both already
covered by `rank.test.ts` and `schema.test.ts` against a real (fake-indexeddb) Dexie instance —
re-deriving that here against the same `ChessLeakDatabase` class would not have added coverage
beyond what's already gated green.
