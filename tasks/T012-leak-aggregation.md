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
- [ ] `computeLeaks(gameRecords, playerRating) → Leak[]` implementing all 8 leak types with min-sample gates
- [ ] Elo-cost + band-weight ranking per spec; below-threshold leaks returned in a separate `collecting` list
- [ ] Each leak carries its evidence: event refs (gameId+ply), games affected, date range, confidence tier
- [ ] Results persisted to `leaks` table via `clearDerived()`+write (always full recompute, never patch)
- [ ] Unit tests per leak type from synthetic event sets; determinism test (same input → same output)
- [ ] **M1 validation**: run against the product owner's real analyzed games (chess.com username in `meta`); paste the ranked output into completion notes for user review

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/rank.ts`, tests.

## Out of scope
UI (T013); drills (T015).
