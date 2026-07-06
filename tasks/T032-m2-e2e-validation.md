---
id: T032
title: End-to-end real-data validation of the shipped flow (M2 exit evidence)
phase: 5
status: in-progress
owner: "implementer/sonnet/2026-07-06"
depends_on: [T030, T031]
---

## Goal
Run the actual shipped product — username → import → analysis → report → leak detail → drills — on the product owner's real Chess.com games, and record the evidence that M2's "usable product" claim is true.

## Context
M2 review finding M1 (docs/reviews/M2-review-2026-07-06.md). The only real-data validation ever run (T027) used a deleted scratch script, predates T028's timeout-cost fix and T029's final-move eval, and touched no UI. No human or agent has ever executed the full flow through the shipped screens. This task is the M2 counterpart of T027: product judgment, not just gate-greenness. Requires a browser (dev server or preview build); if the executing agent lacks browser tooling, do the data-layer portion headlessly (import + analyze + `computeLeaksForUser` + `generateDrillsForUser` against the real account via the real API) and set the task to blocked-on-user for the visual pass rather than skipping it.

## Acceptance criteria
- [ ] Full flow executed on the owner's real account (fresh profile, ≥ 45 Rapid games): import, two-pass analysis to completion, report renders with ranked top-3 + collecting section
- [ ] Ranked output compared against T027's post-fix baseline; differences explained (T029's final-move evals and T028's timeout charge are the expected drivers) — no unexplained rank flips
- [ ] Drill queue populated from real mistakes; at least 3 drill cards hand-checked: position is really from the cited game/ply, solution line is engine-verifiable and findable, provenance line correct
- [ ] SRS behavior spot-checked live: finish a card, confirm its `dueAt`/`interval`/`ease` moved per SM-2 and it left the queue
- [ ] Findings written into this task's completion notes (the M3 review will read them), including any "this doesn't feel like my leak" product-judgment concerns
- [ ] `npm run check` still green afterward (no code changes expected; if validation exposes a defect, file a task rather than fixing unscoped)

## Files
None (validation task) — completion notes in this file; new task files if defects surface.

## Out of scope
Fixing anything found (file follow-ups); deployment (T019).
