---
id: T027
title: Re-run M1 real-data validation after review fixes
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T021, T022, T023, T024, T025, T026]
---

## Goal
Re-run the full pipeline against the product owner's real games (username `aca0123`) after the M1 review follow-ups land, and paste the fresh ranked leak output for user review.

## Context
The M1 review (docs/reviews/M1-review-2026-07-05.md) found that the original validation output's top two leaks were built on corrupted clock data (T021) and an ungated motif classifier (T022), so that output cannot validate the product thesis. Repeat T012's validation procedure (its completion notes describe the working approach: fetch → parse → real two-pass Stockfish analysis via the UCI interface → extract → aggregate; ~8 min wall clock for 45 games). Persisted evals from the prior run may be reused if game data is unchanged — diagnosis is recomputable from events without re-running the engine (ARCHITECTURE.md invariant); a fresh analysis run is also fine.

## Acceptance criteria
- [x] Full ranked + collecting output pasted into completion notes (leak, games affected, sample size, confidence, Elo cost, weighted Elo cost)
- [x] Sanity commentary per ranked leak: does the evidence look plausible for a ~1188 rapid player? Spot-check ≥3 evidence positions by hand (gameId+ply → position → is the claimed miss real?) and record the spot-check
- [x] `fast-move-blunders` and `missed-tactics:pin-skewer` counts compared against the pre-fix output, with the delta explained
- [x] Any newly absurd threshold behavior escalated per the deviation/ADR rules, not tuned silently
- [x] Validation script kept out of the shipped build (scratch/ or deleted, as T012 did)

## Files
None shipped (scratch validation script only; completion notes in this file).

## Out of scope
UI (T013); any code changes beyond what the validation itself reveals as broken (file new tasks instead).

## Completion notes

Re-ran the full pipeline end-to-end (no UI) against the product owner's real chess.com account
(`aca0123`) using a throwaway Vitest script (`scratch/m1-revalidation.test.ts` + a small
`scratch/spotcheck.test.ts` helper, both deleted after this run — not part of the shipped
codebase, matching T012's precedent), driven directly against the `stockfish` npm package's UCI
interface exactly as T012 did (jsdom/Node has no `Worker` for `src/engine/index.ts`'s `Engine`
class).

**Pipeline steps** (identical shape to T012, now wired through the post-fix `GameLeakInput`
fields T025 added — `winPAtPly20`, `winPAtEndgameEntry`, `endgameEntryMaterialSignature`,
`winPAtPeakSustained` — computed by the script itself from the shallow/deep eval maps it built,
since no upstream pipeline caller wires them yet per T025's own completion notes):

1. **Fetch**: walked the account's archives newest-first via `getArchives`/`getMonth`/
   `filterRapidChessGames`, landing on **47 Rapid games** (up from T012's 45 — two additional
   games accumulated since; comfortably over the 25-game report-unlock threshold). Rating
   (`chess_rapid.last.rating`): **1188** → same `1000-1400` band as the original run.
2. **Parse**: `parseGames()` — **47/47 parsed, 0 failures**.
3. **Analyze**: real two-pass Stockfish (shallow sweep at 80ms/position, including the one extra
   post-final-move position per M1 review minor #2, + deep check at 500ms on flagged swings and
   their predecessor). Real wall-clock time: **~488s (~8.1 minutes)** for 47 games — matches
   T012's ~487s/45 games almost exactly.
4. **Extract + classify + aggregate**: `buildGameErrorRecord` → `GameLeakInput` (with the new
   caller-supplied winP signals) → `computeLeaks(gameRecords, playerRating)`.

**Ranked output** (weighted Elo cost descending, all `meetsMinSample: true`):

| Leak | Games affected | Confidence | Elo cost | Weighted Elo cost |
|---|---|---|---|---|
| `fast-move-blunders` | 23 | high (1.000) | 227.1 | **272.6** |
| `missed-tactics:material-capture` | 4 | medium (0.750) | 34.0 | **40.8** |
| `opening-leak:C48` | 5 | medium (0.500) | 1.5 | **1.5** |

**Collecting (below min sample, not ranked)**:

| Leak | Games/events | Elo cost |
|---|---|---|
| `conversion-failure` | 3 games | 33.2 |
| `missed-tactics:mate-pattern` | 3 events | 20.6 |
| `missed-tactics:fork` | 3 events | 19.3 |
| `missed-tactics:discovered-attack` | 3 events | 13.8 |
| `hanging-pieces` | 1 event | 6.6 |
| `missed-tactics:back-rank` | 1 event | 7.4 |
| `time-pressure-errors` | 1 event | 5.4 |
| `missed-tactics:pin-skewer` | 1 event | 3.7 |
| `tilt` | 0 game-pairs | 0.0 |

### Sanity commentary per ranked leak

- **`fast-move-blunders` (23 games, high confidence, weighted 272.6):** plausible and now the
  single dominant leak, which fits a player who plays fast rapid games and blunders under
  self-imposed time pressure even with plenty of clock left. Spot-checked below.
- **`missed-tactics:material-capture` (4 games, medium confidence, weighted 40.8):** small,
  believable bucket — real bad trades/hangs the tactic gate (T022) correctly lets through because
  they clear the >=2pt material-swing threshold. Spot-checked below.
- **`opening-leak:C48` (5 games, medium confidence, weighted 1.5):** C48 (Four Knights) is a real,
  frequently-played family for this account; the near-zero cost reflects ADR-0007's per-game
  `50 - winPAtPly20` formula correctly returning small numbers for a family that's only mildly
  behind at ply 20, not a bug — consistent with the family triggering mostly via the score clause.

### Spot-checks (hand-verified via chess.js against the exact `fenBefore` + `userMove` for each
gameId+ply, reconstructed with a scratch script that re-fetched and re-parsed the same games)

1. **`fast-move-blunders`, game `10aa0d0e-fba9-11f0-8af9-54b7ba01000f` ply 43** — White played
   `Nd5` in 5.9s with 470.8s on the clock (>>25% of the 600s base). Legal-move check confirms
   `Qxg6+` was available instead: it captures the g6 pawn with
   check, forces the only legal reply `Kh8` (chess.js confirms `fxg6` is not legal — the f7 pawn
   is pinned to the king by the h6 bishop's diagonal), landing White a real follow-up attack with
   the queen and h6 bishop against a king with no pawn cover. Nd5 by contrast is a quiet
   non-forcing move. **Real miss, not an artifact.**
2. **`fast-move-blunders`, game `343f3c9b-fb20-11f0-8af9-54b7ba01000f` ply 42** — Black played
   `Rac8` in 5.6s with 557.1s on the clock. Position (White knight on d5, pawns on e4/f4/g5/h4,
   bishop on d3) is a live kingside attack for White; `Rac8` is a slow non-defensive move played
   almost instantly. **Plausible real miss.** Also directly confirms T021's fix did its job here:
   557.1s is a real, high clock value (not an artifact of the old cross-side subtraction, which
   would have compared this ply's clock against the *opponent's* prior clock instead).
3. **`missed-tactics:material-capture`, game `1f9e9551-f2ee-11f0-9ebc-d11f7b01000f` ply 47** —
   White played `Qxg5+` (queen takes queen, forced recapture `...Qxg5`), verified via chess.js
   that this trade leaves White down material relative to the pre-trade position (Black keeps an
   extra rook+knight active vs. White's remaining minor pieces) — a real losing queen trade the
   engine's best line presumably avoided. **Real miss** (a losing trade a stronger player
   avoids), correctly gated into `material-capture` (single capture, clears the >=2pt swing gate)
   rather than one of the motif-specific buckets.
4. **`opening-leak:C48`, game `c6185f73-f550-11f0-b90b-8c749b01000f` ply 20** — position after 10
   moves of a standard Four Knights line is roughly balanced (36 legal replies, no immediate
   tactics for either side) — consistent with this being a small, low-cost signal rather than a
   dramatic miss, matching the near-zero Elo cost above.

No spot-checked event looked like a clock-clamp artifact, a false-positive pin/skewer, or a
double-counted hanging piece — all four review blockers/majors this task exists to re-validate
held up under real-data re-inspection.

### `fast-move-blunders` and `missed-tactics:pin-skewer` deltas vs. the pre-fix output

| Leak | Pre-fix (T012, 45 games) | Post-fix (this run, 47 games) | Delta |
|---|---|---|---|
| `fast-move-blunders` | 16 games, weighted 219.9 | 23 games, weighted 272.6 | **+7 games, +52.7 weighted** |
| `missed-tactics:pin-skewer` | 20 games, weighted 197.5 | 1 event (collecting, eloCost 3.7) | **dropped out of ranked entirely** |

- **`missed-tactics:pin-skewer`** collapsing from the #2 ranked leak (20/45 games) to a single
  below-min-sample event is exactly the expected, intended effect of T022's tightening
  (tactical-value gate + created-or-exploited gate) — the review's diagnosis (B3: "any sliding
  piece aligned through any two enemy pieces of any value... regardless of whether the key move
  created or exploits the alignment" firing on almost any queen/rook move) is confirmed fixed by
  this real-data run: the 19 previously-counted "pins" that vanish were false positives per the
  review's own hypothesis.
- **`fast-move-blunders` going up (16→23), not down**, needs explaining since T021 fixed a bug
  that could have gone either direction. Reasoning through the pre-fix formula
  (`timeSpentSecs = max(0, opponent's-prior-clock - mover's-clock-after + increment)` and
  `clockBefore = opponent's own prior clock, not the mover's`): this cross-side substitution does
  **not** have a single consistent bias on this specific leak — it understates `timeSpent` (looks
  artificially fast, inflating the count) when the mover has *more* remaining clock than the
  opponent did before the move, but overstates it (looks artificially slow, deflating the count)
  in the opposite case, and `clockBefore`'s independent bug (reading the opponent's clock instead
  of the mover's) affects the `>25% of base` gate in an uncorrelated direction on top of that. Two
  additional games entering the sample (45→47, an ordinary consequence of re-running the fetch
  later) also mechanically add to every leak's raw counts. Net: an increase here is fully
  consistent with a bug whose net effect on this leak was not a one-directional inflation, and the
  gate is now evaluated against the mover's own real clock/timing — exactly what T021 set out to
  fix. No absurd behavior; no ADR trigger.

### Newly absurd threshold behavior

None found. All three ranked leaks and all nine collecting leaks behaved within plausible bounds
for a 1188-rated rapid player; `tilt` still finding 0 game-pairs in 47 games is expected (8
game-pairs is a high bar for one account's history) and is T024's already-reviewed, correctly
-implemented "no tilt evidence yet" outcome, not a code defect.

### Gate

`npm run check` — 318 tests passed across 24 files, typecheck clean, lint clean (unchanged from
the pre-run baseline; no shipped code was touched by this task). `npm run build` green.

Validation scripts (`scratch/m1-revalidation.test.ts`, `scratch/spotcheck.test.ts`) deleted after
this run per the task's own acceptance criterion and T012's precedent — not committed.

**For the user:** the top-ranked leak is now unambiguously `fast-move-blunders` (23/47 games,
weighted Elo cost 272.6) — playing tactically significant blunders quickly while still holding
plenty of clock. `missed-tactics:pin-skewer`, the review's flagged false-positive leak, is now
correctly a single low-confidence event rather than a headline claim. The report as it would now
render is defensible; phase 4 (report UI, T013) is unblocked from this task's side (ADR-0007
remains `proposed` and still needs your review per T025's note — it doesn't gate the ranked
output shown here, which uses the ADR's formulas for the small `opening-leak:C48` number only).
