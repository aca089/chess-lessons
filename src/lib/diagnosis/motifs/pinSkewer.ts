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
//
// M1 review B3 tightened this beyond a bare ray-walk: (1) tactical-value
// gate — the front piece must be worth pinning/skewering (not a pawn, unless
// the piece behind is the king, the classic pin case) and, when the piece
// behind isn't the king, it must be worth strictly more than the front piece
// (otherwise there is no genuine skewer threat, just two pieces that happen
// to share a ray); (2) created-or-exploited gate — the alignment must not
// have existed identically before the key move (mirrors the
// discovered-attack checker's `before`/`after` comparison), so a slider that
// was already aligned through the same two enemy pieces pre-move doesn't
// count as the mover "finding" a pin/skewer with this move.

import { Chess, type Square } from 'chess.js'
import { PIECE_VALUES, allPieces, fileOf, opponent, rankOf, squareOf, type Color, type PieceType, type PlacedPiece } from './board'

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
 * True if `position` (the position right after the key move) contains a
 * genuine pin/skewer created or exploited by that move: a sliding piece of
 * `moverColor` aligned through exactly one enemy piece onto a second enemy
 * piece further along the same ray, with no other piece in between at either
 * segment — AND the front piece is actually worth pinning/skewering (a pawn
 * pinned to anything but the king, or two pawns, is not a tactic) — AND the
 * alignment wasn't already sitting there identically before the key move.
 *
 * `before` (the position before the key move) is required so the
 * "created or exploited by the key move" gate can be checked; omitting it
 * (legacy call shape) falls back to only the tactical-value gate, which is
 * still stricter than the pre-B3 behavior.
 */
export function isPinOrSkewer(
  position: Chess,
  moverColor: Color,
  before?: Chess,
  movedToSquare?: Square,
): boolean {
  const enemyColor = opponent(moverColor)
  const attackers = allPieces(position).filter(
    (p) => p.color === moverColor && (p.type === 'b' || p.type === 'r' || p.type === 'q'),
  )

  for (const attacker of attackers) {
    for (const [df, dr] of directionsFor(attacker.type)) {
      const hit = firstTwoAlongRay(position, attacker, df, dr)
      if (!hit) continue
      const [front, back] = hit
      if (front.color !== enemyColor || back.color !== enemyColor) continue
      if (!hasTacticalValue(front, back)) continue
      if (before && wasAlreadyAligned(before, attacker, front, back, df, dr, movedToSquare)) continue
      return true
    }
  }
  return false
}

/**
 * The front piece must be worth pinning/skewering: either the piece behind
 * is the king (the classic pin — even a pinned pawn matters, since moving it
 * would expose check) or the piece behind is worth strictly more than the
 * front piece (a genuine skewer threat — capturing/attacking the front piece
 * first threatens to win the more valuable piece behind). Two low-value
 * pieces of equal-or-descending value (pawn+pawn, pawn behind a knight, etc.)
 * are incidental alignments, not tactics.
 */
function hasTacticalValue(front: PlacedPiece, back: PlacedPiece): boolean {
  if (back.type === 'k') return true
  return PIECE_VALUES[back.type as PieceType] > PIECE_VALUES[front.type as PieceType]
}

/**
 * True if this exact attacker/front/back ray alignment already existed,
 * unchanged, before the key move — i.e. the mover didn't create or newly
 * exploit it. The attacker's own square must also be unaffected by the move
 * (if the attacker itself is the piece that moved, its pre-move square is
 * looked up by continuing to walk the same ray from `before`'s occupant of
 * the same square only when that square isn't the move's destination).
 */
function wasAlreadyAligned(
  before: Chess,
  attacker: PlacedPiece,
  front: PlacedPiece,
  back: PlacedPiece,
  df: number,
  dr: number,
  movedToSquare?: Square,
): boolean {
  // If the attacker itself landed on this square via the key move, the
  // alignment (from this square) cannot have existed before the move.
  if (attacker.square === movedToSquare) return false

  const beforePiece = before.get(attacker.square)
  if (!beforePiece || beforePiece.color !== attacker.color || beforePiece.type !== attacker.type) {
    return false
  }

  const hitBefore = firstTwoAlongRay(before, attacker, df, dr)
  if (!hitBefore) return false
  const [beforeFront, beforeBack] = hitBefore
  return (
    beforeFront.square === front.square &&
    beforeFront.color === front.color &&
    beforeFront.type === front.type &&
    beforeBack.square === back.square &&
    beforeBack.color === back.color &&
    beforeBack.type === back.type
  )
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
