# ADR-0007: Win-probability-forfeited scoring for game-level leaks (#5, #6, #7)

- Status: accepted (2026-07-06, product owner)
- Date: 2026-07-05
- Author: Atul (product owner, relayed via the orchestrating session) + implementer/sonnet (T025)
- Revised: 2026-07-05 by implementer/sonnet (T028) — corrected the leak #2 timeout paragraph below,
  which the M1 re-review (finding N1) found self-contradictory; still `proposed`, awaiting user
  acceptance of this corrected version.

## Context

M1 review (`docs/reviews/M1-review-2026-07-05.md`, major finding M3) flagged that
`gameLevelEvent()` in `src/lib/diagnosis/leaks.ts` gives leaks #5 (conversion failure) and #6
(opening leak) placeholder events with `drop: 0`. Since `eloCost` is derived entirely from summed
event drops (`rank.ts`'s `eloCost()`), any min-sample-met leak of type #5 or #6 is structurally
guaranteed an Elo cost of 0 regardless of how bad the underlying games were — confirmed against
real M1 data, which showed `opening-leak:C48 · Elo cost 0` despite meeting the min-sample gate.
This is exactly the "formula produces absurd real-data results" case that the T012 task context
said should escalate to an ADR rather than be patched silently.

Leaks #5, #6, #7 are *game-level*: unlike leaks #1-4 (single-ply mistake/blunder events) and
leak #8 (game-pair drop-rate comparison), there is no single offending ply to attribute a winP
drop to. The taxonomy's detection rules for #5/#6/#7 are already specified
(`docs/reference/diagnosis-taxonomy.md`'s leak table); this ADR only fixes what each detected
game/family *costs*, once detected — the detection gates in that table are unchanged.

The taxonomy's own ranking formula (`pointsLostPerGame(leak) = Σ min(drop, 100 - opposing winP
floor) / 100 / totalGames`) is expressed in terms of "drop" per event/game, so the fix must
produce a per-game (or per-family-game) point-loss number, not redefine `eloCost()` itself.

## Decision

Each game-level leak's `pointsLost` contribution is the **win probability actually forfeited**
relative to the leak's own detection milestone — "how much of the advantage this game/family had
at the qualifying moment did not convert to the game's own final result" — computed per game (or
per family-game for #6) and summed exactly as `cappedPointsLost` already sums per-event drops for
leaks #1-4.

Win probability of a chess.com per-player `result` string maps to: `win` → 100, `resigned` /
`checkmated` / `timeout` / `abandoned` (and any other loss enum) → 0, `stalemate` / `agreed` /
`repetition` / `insufficient` (and any other draw enum) → 50. This mapping is a new, minimal,
auditable primitive (`resultToWinP`) — not a threshold change to the existing `winP(cp)` formula
(ADR-0004), which continues to convert engine centipawn scores only.

- **Leak #5 (conversion failure):** `pointsLost(game) = winPAtPeak(game) − resultToWinP(game.result)`,
  clamped to `≥ 0`. `winPAtPeak` is the winP value at the moment the existing `reachedWinning`
  sustain condition (winP ≥ 85 for 2+ consecutive of the player's own moves) was first satisfied —
  i.e. the winP reading of the *second* qualifying move, since that is the ply at which "sustained"
  becomes true. This is exactly "what was actually given up after reaching a winning position."

- **Leak #6 (opening leak):** `pointsLost(game) = max(0, 50 − winPAtPly20(game))` for each game in
  a triggered ECO family, i.e. how far behind an even position (winP 50) the opening left the
  player, per game, floored at 0 so a family that trips the *score*-only clause (score ≤ 30%
  despite fine winP-at-20) does not get negative or zero-suppressed credit incorrectly — a family
  can still be flagged via the score clause alone per the taxonomy's detection rule, and games
  within it whose own `winPAtPly20` was fine (or missing) simply contribute 0 points, not a
  negative "insurance" number.

- **Leak #7 (endgame leak):** `pointsLost(game) = winPAtEndgameEntry(game) − resultToWinP(game.result)`,
  clamped to `≥ 0`, applied to each game contributing to a triggered material-signature group. This
  is the same "win probability forfeited after reaching an advantage" shape as leak #5 — both ask
  "you had X% win probability at a milestone (sustained-winning-ply for #5, endgame-entry for #7);
  the game's own eventual result cashed out at less than that; the gap is the cost" — differing
  only in which milestone anchors the "before" side and in the fact #7 is grouped by material
  signature rather than pooled game-wide. Analogous scope to #5/#6 per this task's brief.

- **Leak #2 (time-pressure errors) timeout clause — corrected (T028):** the original text of this
  bullet claimed the existing code (`100 - winPBeforeTimeout`) was already consistent with the
  winP-forfeited philosophy; that claim was wrong; M1 re-review finding N1
  (`docs/reviews/M1-re-review-2026-07-05.md`) caught it before user acceptance. A timeout loss
  cashes out at `resultToWinP('timeout') = 0`, so the win probability actually forfeited is
  `winPBeforeTimeout − 0 = winPBeforeTimeout` — the same shape as leaks #5 and #7 above, with no
  qualifying-milestone winP other than `winPBeforeTimeout` itself. The old code instead charged
  `100 - winPBeforeTimeout`, which is the mirror image: it charges *more* the *worse* the position
  was before the timeout (up to 50 at winP 50) and *less* the *better* it was (down to a mere 5 at
  winP 95) — inverted relative to the intended "you were winning and still lost" signal, and equal
  to the corrected formula only at the single point winP = 50. The corrected code charges
  `winPBeforeTimeout` directly, still gated on `winPBeforeTimeout ≥ 50`.

`gameLevelEvent()`'s `drop` parameter is no longer hardcoded to `0` for leaks #5/#6/#7 — callers
compute the game's own forfeited-winP number per the formulas above and pass it through the same
event/aggregation pipeline (`buildCandidate` → `cappedPointsLost` → `rank.ts`'s `eloCost()`),
unchanged.

## Consequences

- No min-sample-met leak among #5, #6, #7 can have a structurally guaranteed `eloCost` of 0 anymore
  — a leak's cost now varies with how much win probability was actually squandered, matching player
  intuition ("I was winning by a lot and still lost" costs more than "I was only slightly ahead").
- `GameLeakInput` gains the per-game winP readings needed to compute these numbers where not already
  present (`winPAtPeakSustained` for #5, reusing existing `winPAtPly20` for #6 and
  `winPAtEndgameEntry` for #7) — callers upstream of `leaks.ts` (the T010/eventual pipeline-wiring
  code) must supply them, same caller-supplied pattern already used for `winPAtPly20` and
  `winPAtEndgameEntry`.
- This ADR does not change the taxonomy's detection *rules* for #5/#6/#7 (who qualifies), only what
  a qualifying game/family costs once detected — no threshold in
  `docs/reference/diagnosis-taxonomy.md`'s leak table changes.
- Because this is a formula the product owner must sign off on (not an unreviewed implementer
  choice), this ADR starts `proposed` and must be reviewed/accepted by the user before the next
  milestone review treats it as settled.
