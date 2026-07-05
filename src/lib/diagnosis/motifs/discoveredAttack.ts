// Discovered-attack motif checker.
// docs/reference/diagnosis-taxonomy.md: "discovered attack via unveiled
// attacker (moving piece unveils an attack by a piece behind it)".

import { Chess, type Square } from 'chess.js'
import { allPieces, fileOf, opponent, rankOf, squareOf, type Color, type PlacedPiece } from './board'

const ROOK_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const
const BISHOP_DIRECTIONS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const

function directionsFor(type: string): ReadonlyArray<readonly [number, number]> {
  if (type === 'r') return ROOK_DIRECTIONS
  if (type === 'b') return BISHOP_DIRECTIONS
  if (type === 'q') return [...ROOK_DIRECTIONS, ...BISHOP_DIRECTIONS]
  return []
}

/**
 * True if the key move unveiled a discovered attack: a sliding piece of
 * `moverColor` that, once the moving piece vacated its origin square, now has
 * a clear ray onto an enemy piece it did not attack before. `movedToSquare`
 * (the key move's destination) is excluded from the slider candidates — a
 * plain capture/attack by the piece that just moved is not a "discovered"
 * attack, it must come from a *different*, unveiled piece behind it.
 */
export function isDiscoveredAttack(
  before: Chess,
  after: Chess,
  moverColor: Color,
  movedToSquare?: Square,
): boolean {
  const enemyColor = opponent(moverColor)
  const sliders = allPieces(after).filter(
    (p) =>
      p.color === moverColor &&
      (p.type === 'b' || p.type === 'r' || p.type === 'q') &&
      p.square !== movedToSquare,
  )

  for (const slider of sliders) {
    for (const [df, dr] of directionsFor(slider.type)) {
      const targetAfter = firstAlongRay(after, slider.square, df, dr)
      if (!targetAfter || targetAfter.color !== enemyColor) continue

      // Was this same slider already attacking this same enemy piece before
      // the key move (through the same ray, before the mover vacated the
      // origin)? If so it's not newly "unveiled".
      const targetBefore = firstAlongRay(before, slider.square, df, dr)
      const alreadyAttacked =
        targetBefore !== undefined &&
        targetBefore.square === targetAfter.square &&
        targetBefore.color === enemyColor

      if (!alreadyAttacked) return true
    }
  }
  return false
}

function firstAlongRay(
  position: Chess,
  from: Square,
  df: number,
  dr: number,
): PlacedPiece | undefined {
  const bySquare = new Map(allPieces(position).map((p) => [p.square, p]))
  let file = fileOf(from) + df
  let rank = rankOf(from) + dr
  for (;;) {
    const square = squareOf(file, rank)
    if (!square) return undefined
    const piece = bySquare.get(square)
    if (piece) return piece
    file += df
    rank += dr
  }
}
