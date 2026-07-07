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
| 7 | Feedback round 1 | T033–T036 | Owner's 2026-07-06 review addressed: analysis stall fixed (T034), sidebar navigation + profile switching (T035), rename (T036), and the populated-UI click-through (T033) finally witnessed |
| 8 | Feedback round 2 — teach and trust | T037–T041 | All detected leaks surfaced with early-signal labels; drills explain themselves; queue never empty (library + badges); clear-data and visible sync shipped |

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
- M1 review (2026-07-05): NEEDS WORK — [docs/reviews/M1-review-2026-07-05.md](reviews/M1-review-2026-07-05.md). Resolved: follow-ups T021–T027 all landed and were verified by the re-review below.
- **M1 re-review (2026-07-05): APPROVED WITH FOLLOW-UPS** — [docs/reviews/M1-re-review-2026-07-05.md](reviews/M1-re-review-2026-07-05.md). All original blockers/majors verified fixed against the code and re-validated on real data. Phase 4 may start, but T013 should land after (or coordinate with) T029 (pipeline→diagnosis wiring); T028 (leak #2 timeout cost inversion + ADR-0007 correction) must land before M2. User decision still pending: ADR-0007 acceptance (after T028's correction).
- Phases 4–5 (T013–T017) implemented (2026-07-05/06); T028/T029 landed and verified.
- M2 review (2026-07-06): NEEDS WORK — [docs/reviews/M2-review-2026-07-06.md](reviews/M2-review-2026-07-06.md). Resolved: T030 (drill-generation wiring), T031 (SM-2 wiring), T032 (real-data validation) landed; ADR-0007 accepted by the product owner.
- **M2 re-review (2026-07-06): APPROVED WITH FOLLOW-UPS** — [docs/reviews/M2-re-review-2026-07-06.md](reviews/M2-re-review-2026-07-06.md). Both blockers verified fixed in the code with substantive hook-level tests; T032's headless validation independently spot-checked. One major follow-up: T033 (populated-state browser click-through — the rendered report/detail/drill UI has never been seen with real data; T032's "renders" AC clause overstated its headless run). M2 exits; phase 6's remainder (T019, pending credentials) may proceed; the M3 review must verify T033. Open user decision (non-blocking): drill-queue density (~4 cards/100 games by design — widen suitability or keep sparse-but-high-quality).
- **Owner review, feedback round 1 (2026-07-06)**: the owner attempted T033's click-through and found (1) analysis permanently stuck at 0/100 for a fresh profile in the browser — **T034, critical, highest priority on the board**; (2) top-tab navigation rejected, no way to switch username — T035 (spec now in PRODUCT.md "Navigation model"); (3) name rejected — T036 (renames to Chess X-Ray, depends on T035). T033 now depends on T034. Ordering: T034 and T035 can run in parallel (disjoint files); T036 after T035; T033 re-run after T034; T019 (deploy) should wait for all of phase 7 so what ships is what the owner approved. The M3 review must verify T033 AND phase 7. — Resolved: T034/T035/T036 all landed 2026-07-06.
- **Owner review, feedback round 2 (2026-07-06, post phase-7 test)**: product direction sharpened — teach and trust. (1) Reporting floor lowered to 2 samples, report shows ALL detected leaks with early-signal labels — T037 (taxonomy spec + PRODUCT.md updated by planning session, owner decision); this also supersedes the M2 "drill-queue density" open question via (3). (2) Drills must explain why the best move works and why the played move fails — T038 (new product principle "Teach, don't just grade"). (3) Drill queue never empty: curated practice library matched to current leaks, provenance badges distinguishing game-sourced from practice — T039 (depends on T038). (4) Clear-data/start-afresh — T040. (5) Visible sync button with status — T041 (depends on T040). Waves: T037, T038, T040 in parallel (disjoint files); then T039 + T041. T033's click-through re-runs after phase 8; T019 (deploy) waits for phase 8. The M3 review must verify phases 7–8 and T033.
