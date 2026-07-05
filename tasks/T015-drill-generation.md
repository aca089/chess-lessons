---
id: T015
title: Drill generation from mistakes
phase: 5
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T012]
---

## Goal
Turn suitable error events into drill cards: position, solution line, the user's actual (wrong) move, and provenance.

## Context
`drillCards` shape in docs/ARCHITECTURE.md. Suitability filter matters more than volume: only events with deep-pass confirmation, a clearly best solution (winP gap between best and second-best move ≥ 15, verified with a quick multi-PV or second-move eval), and a solution line the user can plausibly find (first move wins material, mates, or saves the game — not a quiet positional squeeze). Cap solution length at 3 user moves.

## Acceptance criteria
- [ ] `generateDrills(events, evals) → DrillCard[]` with the suitability filter; rejected events counted by reason
- [ ] Card fields: fen, sideToMove, solutionLine (SAN), userMove, gameId, playedAt, opponent name; srs fields initialized (dueAt = now)
- [ ] Dedupe: one card per (gameId, ply); regeneration is idempotent
- [ ] Cards persisted; generation runs after leak recompute for newly analyzed games
- [ ] Unit tests: suitability accept/reject fixtures, idempotency

## Files
`src/lib/drills/generate.ts`, tests.

## Out of scope
Scheduling (T017); UI (T016).
