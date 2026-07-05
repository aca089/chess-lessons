# Implementation plan

Owned by the user + planning model. Task details live in `tasks/`; this file is the map.

## Phases

| Phase | Theme | Tasks | Exit criterion |
|---|---|---|---|
| 0 | Foundation | T001–T002 | `npm run check` green; app shell renders at 375px |
| 1 | Ingestion | T003–T006 | Real username → games parsed with clocks → persisted → visible count |
| 2 | Analysis | T007–T009 | 100 real games analyzed in-browser with progress UI, resumable |
| 3 | Diagnosis | T010–T012 | Ranked leaks computed from real data, thresholds per taxonomy spec |
| 4 | Report | T013–T014 | Top-3 leak report with evidence positions on a board |
| 5 | Training | T015–T017 | Daily drill queue from own mistakes, spaced repetition |
| 6 | Loop & ship | T018–T020 | Incremental sync, deploy with COOP/COEP, progress trends |

## Milestones

- **M1 — first honest diagnosis** (end of phase 3): the product owner's real games produce a leak report via console/debug output. This validates the core thesis before UI polish. Everything before M1 is the critical path.
- **M2 — usable product** (end of phase 5): full flow from username to daily drills.
- **M3 — shipped loop** (end of phase 6): deployed, return-visit loop works.

**Every milestone exits through a review gate.** When a milestone's tasks are all done, the `milestone-reviewer` agent runs (Claude sessions: `/milestone-review`; see `.claude/agents/milestone-reviewer.md`). Verdicts: **approved** / **approved with follow-ups** (next phase starts, follow-up tasks join the board) / **needs work** (next phase is gated until the review's follow-up tasks land). Review reports live in `docs/reviews/`. Codex sessions cannot spawn the reviewer — if a milestone completes in a Codex session, note it in `implementation-notes.md` and leave the gate for a Claude session or the user.

## Parallelization map

After T001 lands, three lanes can run concurrently with no file overlap:

- **Data lane**: T003 (API client) → T004 (PGN parser) → T005 (persistence) → T006
- **Engine lane**: T007 (engine worker) → T008 (pipeline, also needs T004/T005)
- **UI lane**: T002 (shell) → T006 (onboard, also needs T003/T005) → T009

Phase 3 tasks (T010–T012) are sequential with each other but independent of UI work. Phase 4/5 UI tasks parallelize against phase 6 logic tasks. Any task's true gate is its `depends_on` list, not its phase number.

## Sequencing rationale

Diagnosis before report UI (phases 3 before 4) because M1 is the riskiest bet: if the leak report doesn't feel true on real games, UI effort is wasted. T009 (analysis progress UI) is deliberately early because the analysis wait is the make-or-break UX moment.

## Risks being managed

- Diagnosis quality → taxonomy spec has explicit thresholds and min-sample rules; T012 acceptance includes running on the owner's real games.
- WASM performance variance → budgets in ARCHITECTURE.md; T008 acceptance includes timing measurement.
- Multi-agent drift → task claim protocol in AGENTS.md; guarded planning docs; ADRs for anything binding.

## Status

- Phases 0–3 (T001–T012) implemented (2026-07-04/05).
- **M1 review (2026-07-05): NEEDS WORK** — [docs/reviews/M1-review-2026-07-05.md](reviews/M1-review-2026-07-05.md). Phase 4 is gated until follow-ups T021, T022, T023, and T027 (re-validation) are done; T024–T026 are non-gating majors that must land before M2. T025 contains a proposed-ADR decision for the user (scoring of game-level leaks).
