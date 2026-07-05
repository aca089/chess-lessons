// Fork motif checker.
// docs/reference/diagnosis-taxonomy.md / T011 acceptance criteria:
// "Fork: after the key move, one piece attacks >=2 pieces whose combined
// value >=5 or includes the king."

import { Chess } from 'chess.js'
import { PIECE_VALUES, allPieces, opponent, type PlacedPiece } from './board'

/**
 * True if `position` (the position right after the key move) contains a fork:
 * some piece of `moverColor` simultaneously attacks >=2 enemy pieces whose
 * combined value is >=5, or whose set includes the enemy king (mate threat /
 * royal fork counts regardless of material value).
 */
export function isFork(position: Chess, moverColor: 'w' | 'b'): boolean {
  const enemyColor = opponent(moverColor)
  const enemyPieces = allPieces(position).filter((p) => p.color === enemyColor)
  const attackerSquares = allPieces(position).filter((p) => p.color === moverColor)

  for (const attacker of attackerSquares) {
    const targets = enemyPieces.filter((enemy) =>
      position.attackers(enemy.square, moverColor).includes(attacker.square),
    )
    if (targets.length < 2) continue
    if (targets.some((t) => t.type === 'k')) return true
    const combinedValue = combinedNonKingValue(targets)
    if (combinedValue >= 5) return true
  }
  return false
}

function combinedNonKingValue(pieces: PlacedPiece[]): number {
  return pieces.filter((p) => p.type !== 'k').reduce((sum, p) => sum + PIECE_VALUES[p.type], 0)
}
