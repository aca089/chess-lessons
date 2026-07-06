---
id: T017
title: Spaced-repetition scheduler
phase: 5
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T015]
---

## Goal
Simple SM-2-style scheduling so failed drills come back soon and mastered ones fade out.

## Context
`srs` fields on drillCards (docs/ARCHITECTURE.md). Keep it simple: quality grades = failed (0) / with-hints (1) / clean (2). Daily queue: all due cards, newest-mistake-first, capped at 6 with a "more" option.

## Acceptance criteria
- [ ] `updateSrs(card, grade) → srs`: failed → interval 1 day, ease −0.15 (floor 1.3); with-hints → interval ×1.2; clean → interval ×ease (initial ease 2.5, initial clean interval 2 days)
- [ ] Cards with reps ≥ 5 and interval > 60 days marked `retired` (excluded from queue, kept for stats)
- [ ] `getDailyQueue(now, cap=6)` per ordering rule above
- [ ] Pure functions + full unit tests including interval progression over simulated weeks
- [ ] Wired into the T016 result hook

## Files
`src/lib/drills/srs.ts`, tests.

## Out of scope
UI (T016); notification/reminders (out of MVP entirely).
