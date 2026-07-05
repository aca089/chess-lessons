---
id: T025
title: Score and detect game-level leaks (#5/#6/#7) meaningfully
phase: 3
status: done
owner: implementer/sonnet/2026-07-05
depends_on: [T023]
---

## Goal
Give conversion-failure and opening leaks a non-zero, defensible Elo cost, and align endgame-leak detection with the taxonomy's game-level rule — via a proposed ADR, since this touches taxonomy formulas.

## Context
M1 review major M3 (docs/reviews/M1-review-2026-07-05.md). `gameLevelEvent` (`src/lib/diagnosis/leaks.ts:128-141`) gives leaks #5 and #6 placeholder events with `drop: 0`, so their `eloCost` is always 0 and they can never rank — the real M1 output shows `opening-leak:C48 · Elo cost 0` despite meeting min sample. The T012 context required an ADR when a formula produced absurd real-data results; that escalation was skipped. Additionally `detectEndgameLeaks` (`leaks.ts:268-269`) requires ≥1 endgame-phase error event, though the spec rule is purely game-level. Candidate scoring approaches to weigh in the ADR: score-based loss (a conversion failure costs the win probability actually forfeited, e.g. `winP at peak − final score`; an opening leak costs `50 − avg winP at ply 20` per game), or summing the constituent events' drops within scope. **This task requires a user decision on the chosen formula — write the ADR as `proposed` and flag it in completion notes.**

## Acceptance criteria
- [x] Proposed ADR in `docs/decisions/` defining pointsLost for game-level leaks (#5, #6, and #2's timeout clause reviewed for consistency), flagged for user review
- [x] Implementation behind the ADR: no min-sample-met leak can have a structurally guaranteed eloCost of 0
- [x] `detectEndgameLeaks` follows the game-level rule (endgame entered with winP ≥ 60, not won) without requiring an error event, or the deviation is explicitly kept and logged with rationale
- [x] Unit tests with hand-computed expected costs; determinism test passes; `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`, `src/lib/diagnosis/rank.ts` (if the formula seam moves), `docs/decisions/`

## Out of scope
Changing the accepted taxonomy doc itself (user-owned); UI presentation of costs (T013).

## Completion notes

Built per the product owner's explicit formula decision (relayed via the orchestrating session,
not chosen unilaterally) — written up as **ADR-0007** (`docs/decisions/0007-winp-forfeited-game-level-leak-scoring.md`),
status `proposed`, **flagged for user review**:

- **Leak #5 (conversion failure):** `pointsLost(game) = max(0, winPAtPeakSustained − resultToWinP(result))`
  — win probability forfeited between the sustained-winning moment and the game's actual result.
- **Leak #6 (opening leak):** `pointsLost(game) = max(0, 50 − winPAtPly20)` per game in a triggered
  ECO family — how far behind even the opening left the player. Floored at 0 so games/families
  triggered only by the score-only clause (fine winP-at-20, bad score) don't get negative credit.
- **Leak #7 (endgame leak):** `pointsLost(game) = max(0, winPAtEndgameEntry − resultToWinP(result))`
  — same "forfeited advantage" shape as #5, anchored at endgame entry instead of the sustained-win
  ply. Analogous scope, worked out per this task's brief since the taxonomy doesn't give #7 a
  formula directly.
- **Leak #2's timeout clause** reviewed: it already computes `100 - winPBeforeTimeout`, which is
  already the winP-forfeited philosophy predating this ADR — left unchanged, only reviewed.

New primitive: `resultToWinP(result)` in `leaks.ts` (win→100, draw enums→50, everything else→0) —
distinct from `winP(cp)` (ADR-0004), which only converts engine centipawn scores.

`detectEndgameLeaks` no longer requires an endgame-phase `ErrorEvent` to exist. It now follows the
taxonomy's game-level rule directly: detection and per-signature grouping key off two new
caller-supplied `GameLeakInput` fields, `winPAtEndgameEntry` (already existed) and the new
`endgameEntryMaterialSignature` (added this task, same caller-supplied pattern — the caller
computes it from the same endgame-entry FEN it already uses to derive `winPAtEndgameEntry`, via
`phase.ts`'s `materialSignature()`). A game with no endgame-phase mistake at all (e.g. a slow
accumulation of small losses, or simply never finding the win) can now still be flagged, matching
"a game can fail to convert an endgame advantage without ever recording a mistake/blunder-grade
drop." Games missing either signal are conservatively excluded (unchanged pattern).

Similarly extended `GameLeakInput` with `winPAtPeakSustained` (leak #5's anchor: the winP reading
at the ply where `reachedWinning`'s 2-consecutive-move sustain condition first became true) — same
caller-supplied pattern as the existing `winPAtPly20`/`winPAtEndgameEntry` fields. None of these new
fields are yet wired from a real upstream pipeline caller (that wiring belongs to whichever task
owns `computeLeaksAndPersist`'s caller, not yet built) — this task only extends the shape leak
detection consumes, consistent with how `winPAtPly20`/`winPAtEndgameEntry` were already
caller-supplied stubs before this task.

Files touched: `src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`,
`docs/decisions/0007-winp-forfeited-game-level-leak-scoring.md`, `docs/decisions/README.md`.
`rank.ts` was not touched — the formula seam stayed inside `leaks.ts`'s `pointsLost` computation,
consistent with how leaks #1-4's `cappedPointsLost` already works; `rank.ts`'s `eloCost()` formula
is unchanged.

Tests added: hand-computed `pointsLost` expectations for leaks #5, #6, #7 (including the draw
case, the missing-signal-scores-0 case, and the no-endgame-error-event case), a `resultToWinP` unit
block, and the determinism test extended to cover the new fields. Full suite: `npm run check` —
318 tests passed, typecheck clean, lint clean; `npm run build` succeeds.

No further deviations beyond what's logged in this ADR — nothing else needed logging in
`implementation-notes.md`'s Deviations section, since the ambiguity here was directly and
explicitly escalated to a proposed ADR per the task's own instruction, not resolved silently.

**For the user:** ADR-0007 is `proposed` — please review the three formulas (in particular the
`resultToWinP` draw mapping of 50, and the floor-at-0 choice for leak #6) and either accept it or
direct a revision before the next milestone review treats it as settled.
