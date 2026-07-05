// Pin/skewer motif checker.
// docs/reference/diagnosis-taxonomy.md: "pin/skewer via ray alignment" —
// an attacker (bishop/rook/queen) aligned on a rank/file/diagonal through
// exactly one enemy piece to a second enemy piece behind it (the pin/skewer
// target chain: attacker -> pinned/skewered piece -> piece behind).
//
// A pin (the classically named case) has the piece behind be the king; a
// skewer has the piece behind be any piece more valuable than (or as
// exchange-significant as) the one in front. The taxonomy only requires
// "ray alignment", so this checker treats both as one motif per spec.

import { Chess } from 'chess.js'
import { allPieces, fileOf, opponent, rankOf, squareOf, type Color, type PlacedPiece } from './board'

const DIRECTIONS = {
  rook: [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const,
  bishop: [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const,
}

/** Which ray directions a sliding piece type can attack along. */
function directionsFor(type: string): ReadonlyArray<readonly [number, number]> {
  if (type === 'r') return DIRECTIONS.rook
  if (type === 'b') return DIRECTIONS.bishop
  if (type === 'q') return [...DIRECTIONS.rook, ...DIRECTIONS.bishop]
  return []
}

/**
 * True if `position` contains a pin/skewer: a sliding piece of `moverColor`
 * aligned through exactly one enemy piece onto a second enemy piece further
 * along the same ray, with no other piece in between at either segment.
 */
export function isPinOrSkewer(position: Chess, moverColor: Color): boolean {
  const enemyColor = opponent(moverColor)
  const attackers = allPieces(position).filter(
    (p) => p.color === moverColor && (p.type === 'b' || p.type === 'r' || p.type === 'q'),
  )

  for (const attacker of attackers) {
    for (const [df, dr] of directionsFor(attacker.type)) {
      const hit = firstTwoAlongRay(position, attacker, df, dr)
      if (!hit) continue
      const [first, second] = hit
      if (first.color === enemyColor && second.color === enemyColor) return true
    }
  }
  return false
}

/**
 * Walks a ray from `attacker` in direction (df, dr) and returns the first two
 * occupied squares encountered (if any), regardless of color — the caller
 * checks colors to decide whether it's a valid pin/skewer chain.
 */
function firstTwoAlongRay(
  position: Chess,
  attacker: PlacedPiece,
  df: number,
  dr: number,
): [PlacedPiece, PlacedPiece] | undefined {
  const pieces = allPieces(position)
  const bySquare = new Map(pieces.map((p) => [p.square, p]))

  let file = fileOf(attacker.square) + df
  let rank = rankOf(attacker.square) + dr
  const found: PlacedPiece[] = []

  while (found.length < 2) {
    const square = squareOf(file, rank)
    if (!square) break
    const piece = bySquare.get(square)
    if (piece) found.push(piece)
    file += df
    rank += dr
  }

  if (found.length < 2) return undefined
  return [found[0] as PlacedPiece, found[1] as PlacedPiece]
}
