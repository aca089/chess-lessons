---
id: T025
title: Score and detect game-level leaks (#5/#6/#7) meaningfully
phase: 3
status: in-progress
owner: implementer/sonnet/2026-07-05
depends_on: [T023]
---

## Goal
Give conversion-failure and opening leaks a non-zero, defensible Elo cost, and align endgame-leak detection with the taxonomy's game-level rule — via a proposed ADR, since this touches taxonomy formulas.

## Context
M1 review major M3 (docs/reviews/M1-review-2026-07-05.md). `gameLevelEvent` (`src/lib/diagnosis/leaks.ts:128-141`) gives leaks #5 and #6 placeholder events with `drop: 0`, so their `eloCost` is always 0 and they can never rank — the real M1 output shows `opening-leak:C48 · Elo cost 0` despite meeting min sample. The T012 context required an ADR when a formula produced absurd real-data results; that escalation was skipped. Additionally `detectEndgameLeaks` (`leaks.ts:268-269`) requires ≥1 endgame-phase error event, though the spec rule is purely game-level. Candidate scoring approaches to weigh in the ADR: score-based loss (a conversion failure costs the win probability actually forfeited, e.g. `winP at peak − final score`; an opening leak costs `50 − avg winP at ply 20` per game), or summing the constituent events' drops within scope. **This task requires a user decision on the chosen formula — write the ADR as `proposed` and flag it in completion notes.**

## Acceptance criteria
- [ ] Proposed ADR in `docs/decisions/` defining pointsLost for game-level leaks (#5, #6, and #2's timeout clause reviewed for consistency), flagged for user review
- [ ] Implementation behind the ADR: no min-sample-met leak can have a structurally guaranteed eloCost of 0
- [ ] `detectEndgameLeaks` follows the game-level rule (endgame entered with winP ≥ 60, not won) without requiring an error event, or the deviation is explicitly kept and logged with rationale
- [ ] Unit tests with hand-computed expected costs; determinism test passes; `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`, `src/lib/diagnosis/rank.ts` (if the formula seam moves), `docs/decisions/`

## Out of scope
Changing the accepted taxonomy doc itself (user-owned); UI presentation of costs (T013).
