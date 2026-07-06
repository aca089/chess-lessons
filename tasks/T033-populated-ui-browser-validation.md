---
id: T033
title: Populated-state browser validation of report, detail, and drill screens
phase: 5
status: todo
owner: ""
depends_on: [T034]
---

## Goal
Close the last M2 validation gap: witness the shipped UI in a real browser **with real populated
data** — a rendered ranked report, a leak-detail evidence board, and a drill card solved through
the actual interactive board — none of which any human or agent has seen (T032 was headless; the
orchestrator's browser pass saw only empty/below-threshold states).

## Context
M2 re-review finding F1 (docs/reviews/M2-re-review-2026-07-06.md). T032 validated the data layer
through the real shipped seams on the owner's 100-game history and hand-verified 3 drill cards;
the orchestrator's browser pass verified onboarding → analysis → empty report/drills with zero
console errors. The untested combination is real populated data × real browser rendering — the
place a react-chessboard integration or perspective/layout defect would hide. The product owner
clicking through their own account is the ideal executor (it doubles as the product-judgment pass);
an agent with browser tooling (dev server + browser automation) is an acceptable substitute.
Analysis of ~100 games takes ~20–25 min of wall clock; a previously analyzed IndexedDB profile can
be reused if one exists.

**Update 2026-07-06:** the owner attempted this click-through and was blocked immediately — analysis
never progressed for a fresh profile (see T034, now a dependency). Re-run this validation only after
T034 lands, and prefer a fresh-profile run so it exercises the fixed path. The owner's other feedback
from the same session became T035 (navigation) and T036 (rename).

## Acceptance criteria
- [ ] /report rendered with a real ranked list; top-3 leak types, evidence counts, and Elo costs
      match a fresh `computeLeaksForUser` result for the same data (T032's table is the reference
      shape; exact numbers may differ if the game window moved — explain any difference)
- [ ] One leak detail opened: evidence positions render on the board oriented to the player's
      color, and the cited before/after winP drop is plausible against the position shown
- [ ] One drill card solved end-to-end through the interactive board (real pointer input): correct
      move accepted, engine reply auto-played, completion grades and the card leaves the queue;
      provenance line (opponent + date) matches the source game
- [ ] Zero console errors across the pass; anything visually broken at 375px noted
- [ ] Findings recorded in this task's completion notes (the M3 review will read them); defects
      found → file follow-up tasks, do not fix unscoped

## Files
None (validation task) — completion notes in this file; new task files if defects surface.

## Out of scope
Fixing anything found; drill-suitability tuning (user decision, see the re-review); deployment (T019).
