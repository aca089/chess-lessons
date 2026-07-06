---
id: T020
title: Leak trends over time
phase: 6
status: in-progress
owner: "implementer/sonnet/2026-07-06"
depends_on: [T012, T018]
---

## Goal
Show whether leaks are actually closing: per-leak rate trends over rolling game windows.

## Context
Product principle: measure inputs (leak rates), not Elo. Reuse `computeDeltas` window math from T018 generalized to a series: leak-event rate per 10 games across the full history. Keep visualization simple — a small sparkline/bar per leak on the report screen or a dedicated trends section; no charting library beyond a hand-rolled SVG sparkline (no new deps without ADR).

## Acceptance criteria
- [ ] `computeTrend(events, leakType, bucketSize=10) → { bucketStartDate, rate }[]`, unit-tested
- [ ] Each reported leak shows its trend with direction annotation ("improving", "steady", "worsening") using the same window logic as deltas
- [ ] Trends suppressed until ≥3 buckets of data ("keep playing — trends unlock at 30 games")
- [ ] Rendered accessibly (values available as text, not color-only)
- [ ] Works at 375px; `npm run check` green

## Files
`src/lib/diagnosis/trends.ts`, `src/features/report/trends/**`.

## Out of scope
Elo tracking, per-opening trend drill-downs, export.
