# Task board

Keep in sync with task-file frontmatter. Statuses: `todo` · `in-progress` · `blocked` · `done`.

| ID | Title | Phase | Status | Owner | Depends on |
|---|---|---|---|---|---|
| [T001](T001-project-scaffold.md) | Project scaffold and tooling | 0 | done | implementer/sonnet/2026-07-04 | — |
| [T002](T002-app-shell.md) | App shell, routing, responsive layout | 0 | done | implementer/sonnet/2026-07-04 | T001 |
| [T003](T003-chesscom-api-client.md) | Chess.com API client | 1 | done | implementer/sonnet/2026-07-04 | T001 |
| [T004](T004-pgn-parser.md) | PGN parser with clock extraction | 1 | done | implementer/sonnet/2026-07-04 | T001 |
| [T005](T005-persistence-layer.md) | IndexedDB persistence layer | 1 | done | implementer/sonnet/2026-07-04 | T001 |
| [T006](T006-onboarding-screen.md) | Onboarding screen and game import | 1 | done | implementer/sonnet/2026-07-05 | T002, T003, T004, T005 |
| [T007](T007-engine-worker.md) | Stockfish WASM engine worker | 2 | done | implementer/sonnet/2026-07-04 | T001 |
| [T008](T008-analysis-pipeline.md) | Two-pass analysis pipeline | 2 | done | implementer/sonnet/2026-07-05 | T004, T005, T007 |
| [T009](T009-analysis-progress-ui.md) | Analysis progress screen | 2 | done | implementer/sonnet/2026-07-05 | T006, T008 |
| [T010](T010-feature-extraction.md) | Per-game error event extraction | 3 | done | implementer/sonnet/2026-07-05 | T008 |
| [T011](T011-motif-classifier.md) | Tactical motif classifier | 3 | done | implementer/sonnet/2026-07-05 | T010 |
| [T012](T012-leak-aggregation.md) | Leak aggregation and ranking | 3 | done | implementer/sonnet/2026-07-05 | T010, T011 |
| [T013](T013-report-screen.md) | Leak report screen | 4 | done | implementer/sonnet/2026-07-05 | T002, T012 |
| [T014](T014-leak-detail.md) | Leak detail with evidence positions | 4 | done | implementer/sonnet/2026-07-05 | T013 |
| [T015](T015-drill-generation.md) | Drill generation from mistakes | 5 | done | implementer/sonnet/2026-07-05 | T012 |
| [T016](T016-drill-ui.md) | Drill screen with interactive board | 5 | done | implementer/sonnet/2026-07-05 | T014, T015 |
| [T017](T017-spaced-repetition.md) | Spaced-repetition scheduler | 5 | done | implementer/sonnet/2026-07-05 | T015 |
| [T018](T018-incremental-sync.md) | Incremental sync and report deltas | 6 | done | implementer/sonnet/2026-07-05 | T012 |
| [T019](T019-deploy.md) | Deployment with COOP/COEP headers | 6 | blocked | implementer/sonnet/2026-07-05 | T013 |
| [T020](T020-progress-trends.md) | Leak trends over time | 6 | done | implementer/sonnet/2026-07-06 | T012, T018 |
| [T021](T021-per-side-clock-semantics.md) | Fix per-side clock semantics (timeSpentSecs, clockBefore) | 3 | done | implementer/sonnet/2026-07-05 | — |
| [T022](T022-missed-tactic-gate.md) | Leak #4 tactic gate and pin/skewer tightening | 3 | done | implementer/sonnet/2026-07-05 | — |
| [T023](T023-hanging-pieces-spec.md) | Leak #3 per spec; remove double-counting | 3 | done | implementer/sonnet/2026-07-05 | T022 |
| [T024](T024-tilt-start-time.md) | Tilt window from game start time | 3 | done | implementer/sonnet/2026-07-05 | T021 |
| [T025](T025-game-level-leak-scoring.md) | Score/detect game-level leaks (#5/#6/#7) + proposed ADR | 3 | done | implementer/sonnet/2026-07-05 | T023 |
| [T026](T026-mate-pattern-fixture.md) | Complete mate-pattern fixture set (T011 AC remedy) | 3 | done | implementer/sonnet/2026-07-05 | — |
| [T027](T027-m1-revalidation.md) | Re-run M1 real-data validation after review fixes | 3 | done | implementer/sonnet/2026-07-05 | T021, T022, T023, T024, T025, T026 |
| [T028](T028-timeout-cost-inversion.md) | Fix leak #2 timeout cost inversion + ADR-0007 correction | 3 | done | implementer/sonnet/2026-07-05 | — |
| [T029](T029-pipeline-diagnosis-wiring.md) | Shipped pipeline→diagnosis wiring (GameLeakInput + final eval) | 3 | done | implementer/sonnet/2026-07-05 | — |
| [T030](T030-drill-generation-wiring.md) | Wire drill generation into the shipped flow | 5 | done | implementer/sonnet/2026-07-06 | — |
| [T031](T031-srs-wiring.md) | Wire SM-2 scheduler into the drill screen; single getDailyQueue | 5 | done | implementer/sonnet/2026-07-06 | — |
| [T032](T032-m2-e2e-validation.md) | End-to-end real-data validation of the shipped flow | 5 | done | implementer/sonnet/2026-07-06 | T030, T031 |
| [T033](T033-populated-ui-browser-validation.md) | Populated-state browser validation of report/detail/drill screens | 5 | done | orchestrator/sonnet/2026-07-07 | T034 |
| [T034](T034-analysis-stall-fix.md) | Bug: analysis never progresses in browser (critical) | 7 | done | implementer/sonnet/2026-07-06 | — |
| [T035](T035-navigation-redesign.md) | Navigation redesign — sidebar, no Start tab, profile switcher | 7 | done | implementer/sonnet/2026-07-06 | — |
| [T036](T036-rebrand.md) | Rename the app to Chess X-Ray | 7 | done | implementer/sonnet/2026-07-06 | T035 |
| [T037](T037-show-all-leaks-early-signals.md) | Report all detected leaks with early-signal floor of 2 | 8 | done | implementer/sonnet/2026-07-07 | — |
| [T038](T038-drill-explanations.md) | Drill explanations — why best works, why yours fails | 8 | done | implementer/sonnet/2026-07-07 | — |
| [T039](T039-practice-drill-library.md) | Practice drill library — never-empty queue, provenance badges | 8 | done | implementer/sonnet/2026-07-07 | T038 |
| [T040](T040-data-management.md) | Clear data and start afresh — profile deletion and full reset | 8 | done | implementer/sonnet/2026-07-07 | — |
| [T041](T041-first-class-sync.md) | First-class sync button with visible status | 8 | done | implementer/sonnet/2026-07-07 | T040 |
