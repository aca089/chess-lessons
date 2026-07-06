---
id: T034
title: "Bug: analysis never progresses in the browser (stuck at 0 of N for hours)"
phase: 7
status: in-progress
owner: "implementer/sonnet/2026-07-06"
depends_on: []
---

## Goal
Find and fix the root cause of the analyze screen sitting at "0 of 100 games analyzed / Estimating…" indefinitely, and make stalls structurally impossible to hide (watchdog + visible error states).

## Context
Reported by the product owner 2026-07-06 while attempting T033's click-through. **This is the highest-priority task on the board — the shipped flow is currently unusable for a fresh profile.**

Observed environment: Chrome **incognito**, dev server `localhost:5173/analyze`, DevTools open. Fresh profile (0 of 100), "Estimating…" ETA, "Early signals: Collecting evidence…", zero visible progress over hours. Network tab: all app modules 304, `stockfish-18-lite-single.js` + both wasm asset URL modules fetched OK — so assets load and the single-thread engine path was selected. No console output was captured (not in screenshot).

Critical triage fact: **T032 ran the identical pipeline headless over the owner's real 100 games and it completed** (~20–25 min). So the engine/pipeline core works; suspects rank accordingly:

1. **Tab-visibility pause logic (T009)** — "pause when tab hidden, resume on visibility". A pause that engages (or persists) while the tab is actually visible, or a resume that never fires, produces exactly this symptom. Check the state machine, including: DevTools-open edge cases, `document.visibilityState` at mount, and whether a paused pipeline shows "0 analyzed + Estimating…" instead of "paused".
2. **UI→pipeline start wiring** — does `/analyze` actually invoke `analyzeAll` for a fresh profile whose import just finished? Race between import completion and pipeline start? Does the pipeline start only from a code path the incognito/fresh-profile flow never hits?
3. **First-evaluate promise never resolving in the browser** — headless harness vs browser worker context differences (module worker creation, wasm instantiation in incognito, message-port wiring). Incognito also has tighter storage quotas — check whether an IndexedDB/quota rejection is being swallowed.
4. **Progress-event subscription** — pipeline actually running but UI subscribed to nothing (events emitted before subscription, or unsubscribed on a re-render).

## Acceptance criteria
- [ ] Root cause identified and stated plainly in completion notes, with the failing sequence reproduced before the fix (repro steps written down)
- [ ] Fresh profile in a clean browser context (normal AND incognito) progresses: first game completes and the counter advances within 90s of reaching /analyze (single-thread dev-server path)
- [ ] Stall watchdog in the pipeline: if no position evaluation completes for 60s while the pipeline believes it is running, it transitions to a visible error state with a retry action — an indefinite "Estimating…" must be unreachable by construction
- [ ] Pause states are honest: when the pipeline is paused (visibility or otherwise), the UI says paused and why, never bare "0 analyzed"; resume verified by hiding/showing the tab
- [ ] Engine init failure and worker crash surface human-readable errors with retry (extend T007's recovery path to the UI)
- [ ] Regression tests: unit tests for the watchdog and pause/resume state machine; the browser-context start-wiring covered at hook level (mock pipeline, assert start is invoked for a fresh profile)
- [ ] Verified in `npm run dev` AND the production build via `vite preview`; `npm run check` green

## Files
`src/features/analyze/**`, `src/engine/pipeline.ts` (watchdog + pause states), `src/engine/` worker wiring as needed.

## Out of scope
Nav redesign (T035); performance tuning; T033's click-through itself (unblocked by this fix).
