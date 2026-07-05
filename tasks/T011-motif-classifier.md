---
id: T011
title: Tactical motif classifier
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T010]
---

## Goal
Classify missed-tactic events by motif (mate pattern, back rank, fork, pin/skewer, discovered attack, trapped piece, material capture) from deep-pass engine lines.

## Context
Classification order and definitions in docs/reference/diagnosis-taxonomy.md. Pure functions on chess.js positions: `classifyMotif(fenBefore, bestLine) → Motif`. Only deep-pass lines are eligible (ADR-0003). This is the fiddliest logic in the codebase — bias toward returning the `material-capture` fallback over a wrong specific label; a false "fork" claim shown to the user is worse than a vague one.

## Acceptance criteria
- [x] Each motif checker implemented as its own tested function; classifier applies them in spec order
- [x] Fork: after the key move, one piece attacks ≥2 pieces whose combined value ≥5 or includes the king
- [x] Pin/skewer via ray alignment; discovered attack via unveiled attacker; back rank via heavy-piece mate on home rank; trapped piece via no-safe-squares
- [x] Fixture suite: ≥4 hand-verified positions per motif (positive) and near-miss negatives for each; all pass
- [x] Ambiguous/unrecognized → `material-capture` fallback, never a guess

## Files
`src/lib/diagnosis/motifs/**`, fixtures.

## Out of scope
Event extraction (T010); aggregation (T012); puzzle generation (T015).

## Completion notes

Built `classifyMotif(fenBefore, bestLine) → Motif` in `src/lib/diagnosis/motifs/classify.ts`,
applying checkers in the exact taxonomy order (mate pattern → back-rank refinement → fork →
pin/skewer → discovered attack → trapped piece → material-capture fallback). Every checker is
its own pure, independently tested function, no React/DB imports:

- `src/lib/diagnosis/motifs/board.ts` — shared primitives: `allPieces`, `applyLine` (walks a SAN
  best line from a FEN, conservatively stopping and reporting `fullyApplied: false` on any
  unparseable move or malformed FEN — never throws), `pseudoDestinations` (piece-type-aware
  destination generator used by the trapped-piece checker, independent of whose turn it is),
  `PIECE_VALUES`, square-algebra helpers (`fileOf`/`rankOf`/`squareOf`/`homeRank`/`opponent`).
- `src/lib/diagnosis/motifs/mate.ts` — `isMatePattern` (line ends in checkmate) and
  `isBackRankMate` (mating piece is a rook/queen landing on the mated king's home rank).
- `src/lib/diagnosis/motifs/fork.ts` — `isFork`: uses chess.js's `attackers(square, color)` to
  find a mover's piece simultaneously attacking ≥2 enemy pieces with combined non-king value ≥5,
  or attacking the enemy king (royal fork, counts regardless of material).
- `src/lib/diagnosis/motifs/pinSkewer.ts` — `isPinOrSkewer`: manual ray walk (chess.js's
  `attackers()` doesn't see through blockers, which is exactly what a pin needs) checking for two
  enemy pieces in a row along one ray from a mover's sliding piece.
- `src/lib/diagnosis/motifs/discoveredAttack.ts` — `isDiscoveredAttack(before, after, moverColor,
  movedToSquare)`: finds a *different* sliding piece (excluding the square the key move landed
  on, so the mover's own new attack doesn't count as "discovered") whose ray attack on an enemy
  piece is new relative to `before`.
- `src/lib/diagnosis/motifs/trappedPiece.ts` — `hasTrappedPiece`: a victim faces a genuine
  material threat (undefended and attacked at all, or defended but some attacker is worth ≤ the
  victim) and every `pseudoDestinations` square is itself attacked — deliberately no static-
  exchange evaluation beyond that one comparison, per the task's fallback-biased mandate.
- `src/lib/diagnosis/motifs/types.ts` — the `Motif` union.
- `src/lib/diagnosis/motifs/fixtures.ts` — 25 positive + 10 near-miss negative hand-verified
  positions (every one mechanically checked against chess.js's legal-move list, resulting board,
  and `attackers()` output via scratch scripts before being committed): mate-pattern ×3,
  back-rank ×4, fork ×4, pin-skewer ×4, discovered-attack ×4, trapped-piece ×4,
  material-capture ×4, plus 10 negatives covering one near-miss per checker (check-not-mate,
  mate-not-back-rank, single-target/low-value forks, broken/absent pin rays, no-slider/
  already-attacking discovered-attack cases, free-escape and defended-attacker-worth-more
  trapped-piece cases).
- `src/lib/diagnosis/motifs/index.ts` — barrel export, wired into `src/lib/diagnosis/index.ts`.

Colocated tests: `board.test.ts`, `mate.test.ts`, `fork.test.ts`, `pinSkewer.test.ts`,
`discoveredAttack.test.ts`, `trappedPiece.test.ts` (unit tests per checker, ~50 tests) plus
`classify.test.ts` (40 tests: all fixtures + fallback edge cases for empty/unparseable/malformed
input). 87 tests total in `motifs/`, 235 across the whole repo.

Gotchas for future agents touching this code:
- chess.js's `attackers(square, color)` respects blockers (it will NOT see "through" an
  intervening piece), so it's perfect for fork/trapped-piece detection but useless for pin/skewer
  detection directly — `pinSkewer.ts` and `discoveredAttack.ts` do their own ray walks instead.
- A "trapped piece" false-positive trap: comparing raw attacker-vs-victim piece value is wrong
  when the victim is *undefended* — an undefended piece is a real threat from an attacker of any
  value (even a queen attacking a bishop). The value comparison only matters when the victim is
  defended (then a low-value victim can shrug off a high-value attacker as a bad trade). Getting
  this backwards produced a false negative on an undefended-rim-bishop fixture during development.
- A discovered-attack false positive: without excluding the moved-to square from the slider
  candidates, the mover's own newly-created attack (e.g. a bishop that just moved onto a long
  diagonal) gets misidentified as a "discovered" attack by itself. `isDiscoveredAttack` takes an
  explicit `movedToSquare` parameter for this reason.
- `applyLine`'s snapshots must preserve enough state for `isBackRankMate` to know *what* delivered
  mate (piece type + destination square) — reconstructing fresh `Chess` instances from FEN alone
  loses move history, so `AppliedLine` carries a separate `lastMove` field rather than relying on
  `.history()` on the snapshot.

No ADR-relevant deviations. `npm run check` (typecheck + lint + 235 tests) and `npm run build`
both green.
