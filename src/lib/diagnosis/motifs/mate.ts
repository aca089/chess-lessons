// Mate-pattern and back-rank motif checkers.
// docs/reference/diagnosis-taxonomy.md: "mate pattern (line ends in mate;
// back-rank if mating move is a heavy piece on the opponent's home rank)".
// Checked first in classification order.

import { homeRank, rankOf } from './board'
import type { AppliedLine } from './board'

/** True if the best line ends in checkmate (the taxonomy's "mate pattern" trigger). */
export function isMatePattern(applied: AppliedLine): boolean {
  return applied.endsInMate
}

/**
 * True if the (already-confirmed) mating move is a heavy piece (rook or
 * queen) landing on the mated king's home rank — the taxonomy's back-rank
 * refinement of "mate pattern". `positions` must be non-empty and the last
 * position must be checkmate (callers should have already checked
 * `isMatePattern`).
 */
export function isBackRankMate(applied: AppliedLine): boolean {
  if (!applied.endsInMate || applied.positions.length === 0 || !applied.lastMove) return false
  const finalPosition = applied.positions[applied.positions.length - 1]
  if (!finalPosition) return false
  const matingMove = applied.lastMove
  if (matingMove.piece !== 'r' && matingMove.piece !== 'q') return false

  // The mated side is whoever is now to move (checkmate means no legal reply).
  const matedColor = finalPosition.turn()
  const mateRank = rankOf(matingMove.to)
  return mateRank === homeRank(matedColor)
}
