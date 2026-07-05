---
id: T008
title: Two-pass analysis pipeline
phase: 2
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T004, T005, T007]
---

## Goal
The resumable batch pipeline: shallow-sweep every stored game, deep-check flagged swings, persist evals, emit progress events.

## Context
Exact algorithm in ADR-0003 and docs/ARCHITECTURE.md. WinP-drop flagging formula in docs/reference/diagnosis-taxonomy.md (implement winP in `src/lib/diagnosis/winprob.ts` so diagnosis tasks reuse it). Movetime constants (~80ms shallow / ~500ms deep) live in `src/engine/config.ts`.

## Acceptance criteria
- [ ] `analyzeAll(callbacks)` processes games newest-first: shallow pass → persist evals + `shallow-done` → flag drops ≥10 winP → deep pass on flagged plies and their predecessors → `done`
- [ ] Fully resumable: killing the worker/tab mid-run loses at most the current game's in-flight pass
- [ ] Progress callbacks: per-game completion, running counts, measured avg seconds/game (basis for ETA in T009)
- [ ] Pause/resume API (analyze screen leaving foreground)
- [ ] Timing measured and recorded in completion notes: seconds/game shallow-only and with deep pass, on the dev machine
- [ ] Tests: swing detection on fixture eval sequences; resumability via analysisState state-machine tests

## Files
`src/engine/pipeline.ts`, `src/engine/config.ts`, `src/lib/diagnosis/winprob.ts`.

## Out of scope
Leak classification (T010–T012); UI (T009).
