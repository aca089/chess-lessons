---
id: T022
title: Leak #4 tactic gate and pin/skewer tightening
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Only classify an error event as a missed tactic when the taxonomy's gate holds — engine best line wins ≥2 pts of material or mates — and stop the pin/skewer checker from firing on incidental, valueless alignments.

## Context
M1 review blocker B3 (docs/reviews/M1-review-2026-07-05.md). `detectMissedTactics` (`src/lib/diagnosis/leaks.ts:199-215`) classifies **every** mistake/blunder into a motif with no "wins ≥2 pts or mates" check, so positional errors become "missed tactics". `isPinOrSkewer` (`src/lib/diagnosis/motifs/pinSkewer.ts`) accepts any mover slider aligned through any two enemy pieces of any value (pawn+pawn qualifies) anywhere on the board, whether or not the key move is involved. Real-data consequence: `missed-tactics:pin-skewer` ranked #2 for the product owner in 20/45 games — implausible and trust-destroying. The material swing of the best line is computable by applying the line from `fenBefore` (see `applyLine` in `motifs/board.ts`) and diffing material, or from the deep eval; pick one, document it, and if it needs a threshold not in the taxonomy, propose it via ADR rather than inventing silently.

## Acceptance criteria
- [x] Events enter motif classification only when the best line mates or wins ≥2 pts (net material or equivalent documented criterion); others never appear under `missed-tactics:*`
- [x] `isPinOrSkewer` requires the alignment to involve pieces of tactical value (e.g. king behind, or front/back piece values that make the ray a genuine pin/skewer — not pawn+pawn) and to be created or exploited by the key move; near-miss negative fixtures added for the newly rejected cases
- [x] Existing motif fixtures still pass (or are corrected with a hand-verification note per change)
- [x] Unit tests: a ≥20-point positional drop whose best line wins no material produces no missed-tactics hit
- [x] Deviations/ADR filed for anything that refines the taxonomy's wording
- [x] `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`, `src/lib/diagnosis/motifs/pinSkewer.ts`, `src/lib/diagnosis/motifs/pinSkewer.test.ts`, `src/lib/diagnosis/motifs/fixtures.ts`, `src/lib/diagnosis/motifs/classify.test.ts`

## Out of scope
Leak #3 redefinition (T023 — it also edits `leaks.ts`; T023 depends on this task to avoid conflicts). Other motif checkers unless a fixture correction requires it.

## Completion notes

**Tactic gate (`src/lib/diagnosis/leaks.ts`):**
- Added `materialSwing(fenBefore, bestLine)`: applies the full best line via `applyLine` (from
  `motifs/board.ts`) and diffs `moverMaterial − opponentMaterial` before vs. after, in standard
  points. Exported for direct unit testing.
- Added `passesTacticGate(event)`: true iff `applyLine(...).endsInMate` or
  `materialSwing(...) >= 2`. `detectMissedTactics` now calls this before `classifyMotif` — events
  that don't pass are skipped entirely and never enter any `missed-tactics:*` bucket. `MISSED_TACTIC_MIN_MATERIAL_SWING = 2` documents the taxonomy's own number (not a new
  threshold).
- `detectHangingPieces` (leak #3) is untouched — it's T023's scope per the Out-of-scope note, and
  it doesn't call the gate (still classifies every blunder's motif to check the `material-capture`
  fallback, which T023 will redefine).

**Pin/skewer tightening (`src/lib/diagnosis/motifs/pinSkewer.ts`):**
- `isPinOrSkewer` gained two optional params, `before: Chess` and `movedToSquare?: Square`
  (mirrors `isDiscoveredAttack`'s existing `before`/`after`/`movedToSquare` shape for consistency).
  Omitting them falls back to only the new tactical-value gate (still stricter than pre-B3).
- **Tactical-value gate** (`hasTacticalValue`): the piece behind must be the king (classic pin —
  any front piece type counts, since even a pinned pawn matters against check) or worth strictly
  more than the front piece (genuine skewer — pawn+pawn, or a lower-value piece behind, no longer
  qualifies).
- **Created-or-exploited gate** (`wasAlreadyAligned`): re-walks the same ray from the attacker's
  square in the position *before* the key move; if the exact same attacker/front/back triple was
  already there (and the attacker's square wasn't the move's destination), the alignment is
  rejected as pre-existing/incidental.
- `classify.ts` now passes `beforeKeyMove` and `keyMoveTo` (already computed there for the
  discovered-attack checker) through to `isPinOrSkewer` — no new position computation needed.

**Tests:**
- `pinSkewer.test.ts`: +4 tests — pawn+pawn negative, front-outvalues-behind negative,
  pre-existing-alignment negative, and a positive control confirming a newly-created alignment
  still fires. All hand-verified via `node -e` chess.js move exploration (see git history for the
  exact FENs/moves tried) before committing.
- `leaks.test.ts`: +6 tests — no-material-no-mate blunder produces zero `missed-tactics:*` hits;
  empty-best-line produces zero hits; a mate-ending line with zero material swing still counts;
  4 `materialSwing` unit tests (empty line, quiet move, single capture, multi-move line).
  Corrected the pre-existing `detectMissedTactics` fork fixture (`bestLine: ['Ne5']` →
  `['Ne5', 'Kd8', 'Nxd7']`) with a hand-verification note in the test — the single-move fork
  threat by itself doesn't clear the new gate; a realistic deep-pass line would include the
  follow-through capture, so the fixture was extended to reflect that rather than weakened.
- `classify.test.ts` / `fixtures.ts`: unchanged, still pass — the gate lives in `leaks.ts`
  upstream of `classifyMotif`, so single-move fixture lines (which only test motif *shape*, not
  the leak-#4 gate) are unaffected; pin-skewer fixtures all newly create their alignment via the
  fixture's own move, so the created-or-exploited gate doesn't reject any of them.

**Deviation logged:** `implementation-notes.md` — material-diff vs. eval-cp swing choice for the
"wins >=2 pts" gate; no ADR needed since no new threshold value was introduced, only a
documented computation method for the taxonomy's existing number.

**Gate:** `npm run check` green — 24 test files, 294 tests, typecheck and lint clean.
`npm run build` green. Note: this worktree had no `node_modules` initially (known artifact per
`implementation-notes.md`'s T006/T008 gotchas); ran `npm install` locally before gating.

**Files touched:** `src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`,
`src/lib/diagnosis/motifs/pinSkewer.ts`, `src/lib/diagnosis/motifs/pinSkewer.test.ts`,
`src/lib/diagnosis/motifs/classify.ts` (one-line call-site update to pass through
`beforeKeyMove`/`keyMoveTo`), `implementation-notes.md`, `tasks/T022-missed-tactic-gate.md`,
`tasks/TASKS.md`.

Note: `classify.ts` is not listed in this task's `## Files`, but the one-line change (passing two
already-computed values through an existing call) was unavoidable to wire the pin/skewer
before/movedTo params through; it does not change `classify.ts`'s own behavior/contract for any
other motif and doesn't touch T023's leak #3 scope. Flagging here per the conservative-deviation
principle since it's outside the literal file list.
