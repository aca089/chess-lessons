---
id: T009
title: Analysis progress screen
phase: 2
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T006, T008]
---

## Goal
The make-or-break waiting experience: progress, ETA, early signals, and an early exit to the report.

## Context
UX per docs/PRODUCT.md screen 2. Early signals come from recomputing leaks incrementally as games finish (T012 when available; until then show raw counts like "6 blunders on moves under 10s" straight from error events if T010 has landed, else games-analyzed count only — degrade gracefully by what's merged).

## Acceptance criteria
- [ ] Progress bar + "N of M games analyzed" + ETA from measured per-game timing (never a fake estimate)
- [ ] Early-signal cards appear as evidence accumulates; no signal shown below taxonomy min-sample floors
- [ ] "View early report" button unlocks at 25 analyzed games while analysis continues in background
- [ ] Copy communicates persistence: leaving and returning resumes visibly from where it stopped (prove it manually)
- [ ] Pause when tab hidden if the engine misbehaves in background; resume on visibility
- [ ] Works at 375px; `npm run check` green

## Files
`src/features/analyze/**`.

## Out of scope
Report rendering (T013); pipeline internals (T008).
