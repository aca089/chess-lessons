---
id: T012
title: Leak aggregation and ranking
phase: 3
status: in-progress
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
- [ ] **M1 validation**: run against the product owner's real analyzed games (chess.com username in `meta`); paste the ranked output into completion notes for user review — **blocked on missing input, see Completion notes**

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

### M1 validation — not completed, missing input

The acceptance criteria requires running `computeLeaks` against the product owner's real
analyzed games and pasting the ranked output here for review. I could not do this because:

1. This is a fully client-side app (ADR-0001) — there is no server-side database or session for
   me to inspect; the real `meta`/`games`/`moveEvals` data only exists inside the product owner's
   own browser IndexedDB, which this agent has no access to.
2. No chess.com username for the product owner is recorded anywhere in the repo, task files, or
   agent memory that I could find — I don't have the one input needed to fetch real games via
   `src/lib/chesscom/`.
3. There is also no UI wiring yet from the analysis pipeline into `computeLeaks`/`computeLeaksAndPersist`
   (that integration is T013's explicit scope, listed out-of-scope here), so even with a username
   there's no shipped path to trigger this end-to-end through the app as it stands today — only a
   throwaway script bypassing the UI could exercise it right now.

Per AGENTS.md's deviation rule, this isn't a spec contradiction or an unmeetable acceptance
criterion caused by an edge case in my own logic — it's a missing external input (the username)
plus a cross-task sequencing gap, so it doesn't fit the ADR/blocked escalation path either. The
conservative choice is to leave this one checkbox unchecked, leave `status: in-progress` (not
`done`), and ask the product owner directly for their chess.com username so this validation can
run for real; everything else in the task (the module, its persistence, and all unit tests) is
complete and gated green. Follow-up: once given a username, either I or the next agent should run
`computeLeaksAndPersist` against that profile's real imported/analyzed games (via a short scratch
script or by waiting for T013's UI) and append the ranked/collecting output here.
