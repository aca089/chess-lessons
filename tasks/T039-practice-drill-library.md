---
id: T039
title: Practice drill library — never-empty queue, provenance badges
phase: 8
status: done
owner: "implementer/sonnet/2026-07-07"
depends_on: [T038]
---

## Goal
The drill queue is never empty: top it up with curated practice positions matching the player's current leaks, and visibly distinguish game-sourced cards from practice cards.

## Context
Owner decision 2026-07-06, spec in docs/PRODUCT.md UX flow item 4. Also resolves the M2 open question about drill-queue density (~4 cards per 100 games was by design; the owner chose "always have drills"). No backend, so practice positions ship as a curated, hand-verified library bundled with the app (JSON fixtures: fen, side to move, solution line, motif/leak tags, one-line theme). Depends on T038 so practice cards get explanations through the same module.

## Acceptance criteria
- [x] `src/lib/drills/library/`: ≥8 verified positions per supported category — fork, pin/skewer, back rank, discovered attack, trapped piece, hanging piece, conversion technique, endgame technique (≥64 total). Every entry machine-checked by a test: position legal (chess.js), solution line legal and, for tactic categories, first solution move wins material or mates per the same checkers T011/T038 use
- [x] Queue policy in one place: due game-sourced cards first (existing SRS order), then library cards matching the player's current reported leaks (highest-ranked leak first, unseen before repeats), up to the daily cap; library cards join SRS on first attempt like any card
- [x] Provenance badges on every card, list and drill view: game-sourced keeps "From your game vs {opponent} · {date}"; library shows "Practice position · {theme}" — the two must be visually distinct at a glance (see Completion notes: no separate "list" view exists in the codebase today — badges cover the one card view that exists)
- [x] Library cards get explanations via T038's module (solution side; "your move" panel only when the user actually played a wrong move)
- [x] Game-sourced generation (T015/T030) unchanged
- [x] Tests: queue mixing policy (due-first, leak-matched top-up, cap), library integrity suite; `npm run check` green

## Files
`src/lib/drills/library/**` (data + loader + integrity tests), `src/lib/drills/` queue policy (coordinate: single `getDailyQueue` from T031), `src/features/drills/**` (badges).

## Out of scope
Programmatic position generation; downloading external puzzle sets (would need an ADR); tuning game-sourced suitability thresholds.

## Completion notes

Built the curated practice-position library and wired it into the daily drill queue as the
"never-empty" top-up, with visually distinct provenance badges.

**Library data** (`src/lib/drills/library/positions.ts`): 64 hand-constructed, mechanically
verified positions, 8 per category across all 8 required categories (fork, pin-skewer, back-rank,
discovered-attack, trapped-piece, hanging-piece, conversion-technique, endgame-technique). Every
position was iteratively built and verified via a scratch Vitest harness (deleted before commit)
using the project's own checkers — `chess.js` for legality, `applyLine`/`materialSwing` from
`src/lib/diagnosis/leaks.ts` (the same functions T038's explanation module and T011's classifier
use) to confirm each tactic-category position's first solution move wins ≥2 points of material or
mates. `endgame-technique`/`conversion-technique` are explicitly non-tactic categories per this
task's own AC wording ("for tactic categories") and are only legality-checked, not material-gated.

**Files touched**:
- `src/lib/drills/library/positions.ts` — the 64-position data table + category/type exports.
- `src/lib/drills/library/positions.test.ts` — integrity suite (179 assertions: legality,
  solution-line legality, material/mate gate for the 6 tactic categories, non-empty themes,
  ≥8-per-category / ≥64-total counts).
- `src/lib/drills/library/match.ts` (+ `match.test.ts`) — maps a taxonomy `LeakType` to the
  library category(ies) that address it (missed-tactics motifs map 1:1 to their tactic category;
  `mate-pattern` falls back to `back-rank`, `material-capture` falls back to `hanging-piece`;
  leaks 1/2/6/8 have no library analogue and map to nothing).
- `src/lib/drills/library/loader.ts` (+ `loader.test.ts`) — `toLibraryCard`: pure conversion of a
  `LibraryPosition` into a fresh, due-now `DrillCard` tagged `source: 'library'`.
- `src/lib/drills/library/queue.ts` (+ `queue.test.ts`) — the DB-touching wiring
  (`getDailyQueueForUser`): loads existing cards + leaks, ranks library categories by the leaks'
  persisted `eloCost` (highest first), and calls the pure mixing policy below; persists newly-picked
  library cards immediately so repeat calls treat them as "seen" (not re-picked, but still subject
  to their own `srs.dueAt` via the ordinary due-card path).
- `src/lib/drills/library/index.ts` — barrel.
- `src/lib/drills/srs.ts` — added `getMixedDailyQueue(gameSourcedCards, pickLibraryTopUp, now,
  cap)`: the single queue-mixing policy function (due-first via the existing `getDailyQueue`, then
  library top-up for any remaining slots) — this is the "single place" the task's `## Files` note
  asked for, coordinating with T031's `getDailyQueue` rather than duplicating its logic.
  `srs.test.ts` gained 3 new tests for it.
- `src/lib/db/types.ts` — additive `DrillCard.source?: 'library'` and `.theme?: string` fields
  (same pattern as T017's `SrsState.retired` / T038's `refutation`): every existing `DrillCard`
  literal/fixture still type-checks with no migration.
- `src/features/drills/useDrillSession.ts` — swapped the raw `getDailyQueue(allCards, …)` call for
  `getDailyQueueForUser(db, username, now, cap)` (the library-aware queue); `loadProvenance` now
  branches on `card.source === 'library'` to skip the game lookup and return the theme instead;
  `DrillProvenance` gained an optional `source` field so the UI can render the two badge styles.
- `src/features/drills/ProvenanceBadge.tsx` (new) — renders the two visually distinct badges:
  game-sourced keeps the pre-existing "From your game vs {opponent} · {date} — you played {move}
  here and lost ground" text; library shows a pill-style badge ("♛ Practice position · {theme}")
  with a distinct border/background color. Both carry `data-testid="provenance-badge"` and
  `data-provenance-source` for tests.
- `src/features/drills/index.tsx` — uses `ProvenanceBadge` instead of the inline paragraph;
  `formatDate` moved into the badge component (no longer needed in the screen itself).
- `docs/ARCHITECTURE.md` — factual update to the `drillCards` schema line (additive fields only).

**Verification**: `npm run check` (typecheck + lint + full test suite) green — 60 test files, 746
tests. `npm run build` green.

**Gotcha for the next agent**: adding the library top-up is a real, deliberate behavior change
("never empty queue" is this task's whole point) that broke 8 pre-existing tests in
`src/features/drills/index.test.tsx` and `useDrillSession.test.ts` whose assertions assumed a
one-or-two-card fixture leaves the queue empty/complete once finished. All 8 were updated (not
weakened) to assert the new, correct behavior — see the implementation-notes.md T039 deviation
entry for the full list and reasoning. If a future task changes `DEFAULT_QUEUE_CAP` or the top-up
policy again, expect similar test updates.

No ADR was needed: no accepted ADR was contradicted, and the two additive schema fields follow the
established optional-field pattern (T017, T038) rather than introducing a new data-model shape.
