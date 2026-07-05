// Trapped-piece motif checker.
// docs/reference/diagnosis-taxonomy.md: "trapped piece via no-safe-squares".
//
// A piece is "trapped" when it is under a genuine material threat (attacked,
// and either undefended outright, or attacked by a piece worth no more than
// itself so the exchange still favors the attacker) and it has literally no
// safe destination square to flee to — every square it could move to is
// itself attacked by some enemy piece. This is deliberately a simple,
// conservative "no safe squares" check (per T011's bias toward the
// material-capture fallback over a wrong specific label) — it does not
// attempt full static-exchange evaluation, just "is any enemy piece
// attacking this square at all".

import { Chess } from 'chess.js'
import { PIECE_VALUES, allPieces, opponent, pseudoDestinations, type Color } from './board'

/**
 * True if `position` contains a trapped piece belonging to `victimColor`
 * (the side *not* to move after the key move, i.e. the opponent of the
 * mover who just created the threat): some non-king piece faces a genuine
 * material threat and every pseudo-legal destination square for that piece
 * is also attacked by the enemy.
 */
export function hasTrappedPiece(position: Chess, victimColor: Color): boolean {
  const attackerColor = opponent(victimColor)
  const victims = allPieces(position).filter((p) => p.color === victimColor && p.type !== 'k')

  for (const victim of victims) {
    const attackers = position.attackers(victim.square, attackerColor)
    if (attackers.length === 0) continue

    const isDefended = position.attackers(victim.square, victimColor).length > 0
    if (isDefended) {
      // Defended: only a real threat if some attacker is worth no more than
      // the victim (otherwise capturing there is a bad trade for the
      // attacker once the defender recaptures).
      const cheapestAttackerValue = Math.min(
        ...attackers.map((sq) => {
          const attackerPiece = position.get(sq)
          return attackerPiece
            ? PIECE_VALUES[attackerPiece.type as keyof typeof PIECE_VALUES]
            : Infinity
        }),
      )
      if (cheapestAttackerValue > PIECE_VALUES[victim.type]) continue
    }
    // Undefended: any attacker at all wins the piece outright — always a
    // genuine threat regardless of relative piece values.

    const destinations = pseudoDestinations(position, victim.square)
    const hasSafeSquare = destinations.some(
      (dest) => position.attackers(dest, attackerColor).length === 0,
    )
    if (!hasSafeSquare) return true
  }
  return false
}
