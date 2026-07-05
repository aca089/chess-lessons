---
id: T024
title: Tilt window from game start time, not end time
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T021]
---

## Goal
Make leak #8's "games started < 10 min after a loss" test use the game's start time, so tilt detection can actually fire in rapid.

## Context
M1 review major M2 (docs/reviews/M1-review-2026-07-05.md). `buildGameErrorRecord` (`src/lib/diagnosis/events.ts:250-253`) compares the current game's **endTime** with the previous loss's endTime, so the whole game plus the gap must fit inside 10 minutes — near-impossible for 10-minute rapid games. The real M1 run found 0 tilt pairs in 45 games from an active player. Chess.com provides only `end_time`; derive start time as `endTime − elapsed`, where elapsed is reconstructible from the parsed move clocks (base − final clock per side, plus increments) — the PGN `StartTime` header is an alternative if the parser exposes it. Depends on T021 because both tasks edit `events.ts` and correct clock semantics are a prerequisite for a clock-derived duration.

## Acceptance criteria
- [ ] Game start time derived (document the method and its precision) and used for the tilt window test
- [ ] Unit test: a 15-minute game beginning 2 minutes after a loss **is** flagged; one beginning 15 minutes after **is not**
- [ ] Existing tilt boundary tests updated with hand-computed expectations
- [ ] `npm run check` green

## Files
`src/lib/diagnosis/events.ts`, `src/lib/diagnosis/events.test.ts` (plus `src/lib/pgn/**` only if start-time derivation lands in the parser)

## Out of scope
Tilt's baseline-multiplier logic in `leaks.ts` (correct as implemented).
