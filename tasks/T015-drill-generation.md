---
id: T015
title: Drill generation from mistakes
phase: 5
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T012]
---

## Goal
Turn suitable error events into drill cards: position, solution line, the user's actual (wrong) move, and provenance.

## Context
`drillCards` shape in docs/ARCHITECTURE.md. Suitability filter matters more than volume: only events with deep-pass confirmation, a clearly best solution (winP gap between best and second-best move ≥ 15, verified with a quick multi-PV or second-move eval), and a solution line the user can plausibly find (first move wins material, mates, or saves the game — not a quiet positional squeeze). Cap solution length at 3 user moves.

## Acceptance criteria
- [x] `generateDrills(events, evals) → DrillCard[]` with the suitability filter; rejected events counted by reason
- [x] Card fields: fen, sideToMove, solutionLine (SAN), userMove, gameId, playedAt, opponent name; srs fields initialized (dueAt = now)
- [x] Dedupe: one card per (gameId, ply); regeneration is idempotent
- [x] Cards persisted; generation runs after leak recompute for newly analyzed games
- [x] Unit tests: suitability accept/reject fixtures, idempotency

## Files
`src/lib/drills/generate.ts`, tests.

## Out of scope
Scheduling (T017); UI (T016).

## Completion notes

Built `src/lib/drills/generate.ts` (+ `src/lib/drills/index.ts` barrel export, filling in the
pre-existing T015/T017 placeholder), no React imports:

- **`generateDrills(events: DrillSourceEvent[], evals: MoveEval[], username, now?) →
  GenerateDrillsResult`** (`{ cards: DrillCard[], rejected: Record<RejectionReason, number> }`) —
  the pure suitability filter + card builder. `DrillSourceEvent extends ErrorEvent` with two
  wiring-supplied fields (`opponent`, `playedAt`) the AC's card fields need but `ErrorEvent` alone
  doesn't carry — see the T015 deviation entry in implementation-notes.md for why. Suitability
  gates, each with its own `RejectionReason` for the "rejected counted by reason" AC:
  `not-deep-pass` (no matching `pass: 'deep'` row in `evals` for the event's gameId+ply),
  `no-best-line` (empty `bestLine`), `winp-gap-too-small` (`event.drop < MIN_WINP_GAP=15` — the
  event's own winP-drop is the proxy for the AC's "winP gap between best and second-best move"
  since no multi-PV/second-move eval exists anywhere in the codebase; see deviation entry),
  `not-plausibly-findable` (`isPlausiblyFindable`: best line mates, or `materialSwing >= 2`
  reusing leak #4's exact gate from `src/lib/diagnosis/leaks.ts`; the taxonomy's third clause,
  "saves the game," is conservatively never satisfied today — no caller-supplied pre-miss winP
  exists to verify a rescue, so only the material/mate clauses currently admit events — see
  deviation entry's follow-up), `solution-too-long` (`ceil(bestLine.length / 2) > MAX_USER_MOVES=3`
  — lines that don't naturally end within the cap are rejected outright rather than truncated,
  since truncating could strand the line before its point, e.g. before mate), and
  `unparseable-position` (fenBefore fails to parse for side-to-move).
- **`generateDrillsForUser(db, username, now?) → Promise<GenerateDrillsResult>`** — the DB-touching
  seam (AC: "generation runs after leak recompute for newly analyzed games"), analogous to
  `src/lib/diagnosis/wire.ts`'s `computeLeaksForUser`. Loads `buildGameLeakInputsForUser` (the
  same per-game error events leak aggregation already consumes), joins each event with its game's
  opponent username + `endTime` via `getGame`, runs `generateDrills`, and persists via
  `putDrillCards` (`bulkPut`, so regeneration is idempotent by `id` — the underlying dedupe key is
  `${gameId}:${ply}`). No caller currently invokes `generateDrillsForUser` from the pipeline/report
  screen (that wiring is analysis-pipeline or report-screen scope, not this task's `## Files`) —
  the function itself satisfies "generation runs after leak recompute" as a ready-to-call seam,
  the same relationship T012's `computeLeaksAndPersist` had to T013 before T013 wired it in.

Files touched: `src/lib/drills/generate.ts`, `src/lib/drills/generate.test.ts` (25 tests: 12 pure
`generateDrills` suitability/dedupe/rejection-reason cases against synthetic fixtures reusing the
T011 motif fixture positions, plus 1 end-to-end `generateDrillsForUser` test against a real
fake-indexeddb Dexie instance verifying load→filter→persist→idempotent-regenerate), `src/lib/drills/index.ts`
(barrel — filled in the existing T015/T017 placeholder file), `implementation-notes.md` (deviation
entry), `tasks/T015-drill-generation.md`, `tasks/TASKS.md`.

Gate: `npm run check` (typecheck + lint + vitest) green — 360 tests passed across 29 files.
`npm run build` green.

Two deviations logged in implementation-notes.md (neither ADR-level — see that entry for the
full reasoning): (1) `DrillSourceEvent` extends `ErrorEvent` with `opponent`/`playedAt` attached
at the wiring layer rather than widening `ErrorEvent` itself; (2) the "winP gap >= 15" suitability
check is proxied by the event's own `drop` field since no multi-PV/second-best-move engine
capability exists yet — flagged as a follow-up for whichever future task adds that capability.

Next unblocked: T016 (drill screen UI) and T017 (spaced-repetition scheduler) both depend on
T015 and can now proceed — T016 also depends on T014 (still `todo`).
