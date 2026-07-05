---
id: T027
title: Re-run M1 real-data validation after review fixes
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T021, T022, T023, T024, T025, T026]
---

## Goal
Re-run the full pipeline against the product owner's real games (username `aca0123`) after the M1 review follow-ups land, and paste the fresh ranked leak output for user review.

## Context
The M1 review (docs/reviews/M1-review-2026-07-05.md) found that the original validation output's top two leaks were built on corrupted clock data (T021) and an ungated motif classifier (T022), so that output cannot validate the product thesis. Repeat T012's validation procedure (its completion notes describe the working approach: fetch → parse → real two-pass Stockfish analysis via the UCI interface → extract → aggregate; ~8 min wall clock for 45 games). Persisted evals from the prior run may be reused if game data is unchanged — diagnosis is recomputable from events without re-running the engine (ARCHITECTURE.md invariant); a fresh analysis run is also fine.

## Acceptance criteria
- [ ] Full ranked + collecting output pasted into completion notes (leak, games affected, sample size, confidence, Elo cost, weighted Elo cost)
- [ ] Sanity commentary per ranked leak: does the evidence look plausible for a ~1188 rapid player? Spot-check ≥3 evidence positions by hand (gameId+ply → position → is the claimed miss real?) and record the spot-check
- [ ] `fast-move-blunders` and `missed-tactics:pin-skewer` counts compared against the pre-fix output, with the delta explained
- [ ] Any newly absurd threshold behavior escalated per the deviation/ADR rules, not tuned silently
- [ ] Validation script kept out of the shipped build (scratch/ or deleted, as T012 did)

## Files
None shipped (scratch validation script only; completion notes in this file).

## Out of scope
UI (T013); any code changes beyond what the validation itself reveals as broken (file new tasks instead).
