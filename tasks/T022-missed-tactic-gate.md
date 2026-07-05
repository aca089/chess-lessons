---
id: T022
title: Leak #4 tactic gate and pin/skewer tightening
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: []
---

## Goal
Only classify an error event as a missed tactic when the taxonomy's gate holds — engine best line wins ≥2 pts of material or mates — and stop the pin/skewer checker from firing on incidental, valueless alignments.

## Context
M1 review blocker B3 (docs/reviews/M1-review-2026-07-05.md). `detectMissedTactics` (`src/lib/diagnosis/leaks.ts:199-215`) classifies **every** mistake/blunder into a motif with no "wins ≥2 pts or mates" check, so positional errors become "missed tactics". `isPinOrSkewer` (`src/lib/diagnosis/motifs/pinSkewer.ts`) accepts any mover slider aligned through any two enemy pieces of any value (pawn+pawn qualifies) anywhere on the board, whether or not the key move is involved. Real-data consequence: `missed-tactics:pin-skewer` ranked #2 for the product owner in 20/45 games — implausible and trust-destroying. The material swing of the best line is computable by applying the line from `fenBefore` (see `applyLine` in `motifs/board.ts`) and diffing material, or from the deep eval; pick one, document it, and if it needs a threshold not in the taxonomy, propose it via ADR rather than inventing silently.

## Acceptance criteria
- [ ] Events enter motif classification only when the best line mates or wins ≥2 pts (net material or equivalent documented criterion); others never appear under `missed-tactics:*`
- [ ] `isPinOrSkewer` requires the alignment to involve pieces of tactical value (e.g. king behind, or front/back piece values that make the ray a genuine pin/skewer — not pawn+pawn) and to be created or exploited by the key move; near-miss negative fixtures added for the newly rejected cases
- [ ] Existing motif fixtures still pass (or are corrected with a hand-verification note per change)
- [ ] Unit tests: a ≥20-point positional drop whose best line wins no material produces no missed-tactics hit
- [ ] Deviations/ADR filed for anything that refines the taxonomy's wording
- [ ] `npm run check` green

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`, `src/lib/diagnosis/motifs/pinSkewer.ts`, `src/lib/diagnosis/motifs/pinSkewer.test.ts`, `src/lib/diagnosis/motifs/fixtures.ts`, `src/lib/diagnosis/motifs/classify.test.ts`

## Out of scope
Leak #3 redefinition (T023 — it also edits `leaks.ts`; T023 depends on this task to avoid conflicts). Other motif checkers unless a fixture correction requires it.
