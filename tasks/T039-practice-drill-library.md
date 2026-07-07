---
id: T039
title: Practice drill library — never-empty queue, provenance badges
phase: 8
status: in-progress
owner: "implementer/sonnet/2026-07-07"
depends_on: [T038]
---

## Goal
The drill queue is never empty: top it up with curated practice positions matching the player's current leaks, and visibly distinguish game-sourced cards from practice cards.

## Context
Owner decision 2026-07-06, spec in docs/PRODUCT.md UX flow item 4. Also resolves the M2 open question about drill-queue density (~4 cards per 100 games was by design; the owner chose "always have drills"). No backend, so practice positions ship as a curated, hand-verified library bundled with the app (JSON fixtures: fen, side to move, solution line, motif/leak tags, one-line theme). Depends on T038 so practice cards get explanations through the same module.

## Acceptance criteria
- [ ] `src/lib/drills/library/`: ≥8 verified positions per supported category — fork, pin/skewer, back rank, discovered attack, trapped piece, hanging piece, conversion technique, endgame technique (≥64 total). Every entry machine-checked by a test: position legal (chess.js), solution line legal and, for tactic categories, first solution move wins material or mates per the same checkers T011/T038 use
- [ ] Queue policy in one place: due game-sourced cards first (existing SRS order), then library cards matching the player's current reported leaks (highest-ranked leak first, unseen before repeats), up to the daily cap; library cards join SRS on first attempt like any card
- [ ] Provenance badges on every card, list and drill view: game-sourced keeps "From your game vs {opponent} · {date}"; library shows "Practice position · {theme}" — the two must be visually distinct at a glance
- [ ] Library cards get explanations via T038's module (solution side; "your move" panel only when the user actually played a wrong move)
- [ ] Game-sourced generation (T015/T030) unchanged
- [ ] Tests: queue mixing policy (due-first, leak-matched top-up, cap), library integrity suite; `npm run check` green

## Files
`src/lib/drills/library/**` (data + loader + integrity tests), `src/lib/drills/` queue policy (coordinate: single `getDailyQueue` from T031), `src/features/drills/**` (badges).

## Out of scope
Programmatic position generation; downloading external puzzle sets (would need an ADR); tuning game-sourced suitability thresholds.
