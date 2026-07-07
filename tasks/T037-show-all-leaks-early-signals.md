---
id: T037
title: Report all detected leaks with early-signal floor of 2
phase: 8
status: in-progress
owner: "implementer/sonnet/2026-07-07"
depends_on: []
---

## Goal
Lower the leak reporting floor to 2 samples and show every detected leak in the ranked report (no top-3 cutoff), with honest confidence labeling.

## Context
Owner decision 2026-07-06, now specified in docs/reference/diagnosis-taxonomy.md ("Reporting floor" paragraph — read it, the semantics are exact) and docs/PRODUCT.md ("Confidence, not silence"). Summary: floor = 2 of the leak's sample unit; below the old "full confidence at" minimums → "early signal" label with exact counts; single-sample detections → collecting-evidence section; the report lists all reported leaks ranked by the existing eloCost × bandWeight.

## Acceptance criteria
- [ ] `detectLeaks`/`computeLeaks` report any leak at ≥2 of its sample unit; result carries an `earlySignal` flag when below the full-confidence minimum; confidence formula unchanged
- [ ] Report screen renders ALL reported leaks ranked (remove the top-3 cap); the top of the list keeps its visual emphasis; early-signal leaks show the label + exact sample count ("early signal — 2 games")
- [ ] Collecting-evidence section now holds only single-sample detections
- [ ] Deltas (T018) and trends (T020) window minimums intentionally unchanged — per the taxonomy note; add a code comment where the thresholds diverge so nobody "unifies" them later
- [ ] Existing tests updated to the new floor; new tests: a 2-event leak is reported+flagged, a 1-event detection lands in collecting; `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts` (+ its tests), `src/features/report/**` (list rendering, labels, copy).

## Out of scope
Drill changes (T038/T039); threshold changes other than the reporting floor.
