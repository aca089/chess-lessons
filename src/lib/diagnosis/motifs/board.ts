// Shared low-level board helpers for the motif checkers. Pure functions on
// chess.js positions, no React/DB imports (see AGENTS.md and
// docs/reference/diagnosis-taxonomy.md's motif section).

import { Chess, type Square } from 'chess.js'

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type Color = 'w' | 'b'

/** Standard piece values used for fork/skewer "combined value" checks (taxonomy spec). */
export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
}

export interface PlacedPiece {
  square: Square
  type: PieceType
  color: Color
}

/** All pieces currently on the board, with their squares. */
export function allPieces(chess: Chess): PlacedPiece[] {
  const pieces: PlacedPiece[] = []
  for (const row of chess.board()) {
    for (const square of row) {
      if (!square) continue
      pieces.push({ square: square.square, type: square.type as PieceType, color: square.color })
    }
  }
  return pieces
}

/**
 * Applies a sequence of SAN moves to a FEN, stopping (and returning as far as
 * it got) if any move fails to parse — the conservative behavior for
 * possibly-truncated or mate-terminated engine lines. Returns the list of
 * intermediate `Chess` snapshots taken *after* each successfully applied move
 * (index 0 = position after the first move), plus whether the final move in
 * the line delivered checkmate and that final move's verbose details (piece,
 * destination square) for the back-rank check, which needs "what actually
 * delivered mate" and can't recover that from a bare FEN snapshot.
 */
export interface AppliedLine {
  positions: Chess[]
  /** True if the last successfully applied move delivered checkmate. */
  endsInMate: boolean
  /** True if every move in `line` was applied without error. */
  fullyApplied: boolean
  /** Verbose details of the last successfully applied move, if any. */
  lastMove?: { piece: PieceType; to: Square }
}

export function applyLine(fenBefore: string, line: string[]): AppliedLine {
  const positions: Chess[] = []
  let chess: Chess
  try {
    chess = new Chess(fenBefore)
  } catch {
    return { positions, endsInMate: false, fullyApplied: false }
  }
  let endsInMate = false
  let lastMove: { piece: PieceType; to: Square } | undefined
  for (const san of line) {
    let move
    try {
      move = chess.move(san)
    } catch {
      return { positions, endsInMate, fullyApplied: false, lastMove }
    }
    positions.push(new Chess(chess.fen()))
    endsInMate = chess.isCheckmate()
    lastMove = { piece: move.piece as PieceType, to: move.to }
  }
  return { positions, endsInMate, fullyApplied: true, lastMove }
}

/** Opposite color. */
export function opponent(color: Color): Color {
  return color === 'w' ? 'b' : 'w'
}

/** File letter (a-h) and rank digit (1-8) for a square. */
export function fileOf(square: Square): number {
  return square.charCodeAt(0) - 'a'.charCodeAt(0)
}
export function rankOf(square: Square): number {
  return Number(square[1]) - 1
}

export function squareOf(file: number, rank: number): Square | undefined {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return undefined
  return (String.fromCharCode('a'.charCodeAt(0) + file) + String(rank + 1)) as Square
}

/** The home back rank for a color: rank 1 for white, rank 8 for black (0-based: 0 or 7). */
export function homeRank(color: Color): number {
  return color === 'w' ? 0 : 7
}

const KNIGHT_OFFSETS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const

const KING_OFFSETS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const

const ROOK_RAY_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

const BISHOP_RAY_DIRECTIONS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const

/**
 * Pseudo-legal destination squares for the piece at `square` — i.e. squares
 * it could physically move to given board occupancy, ignoring whose turn it
 * is and ignoring whether the move would leave its own king in check. Used
 * by the trapped-piece checker, which asks "does this piece have *any*
 * square to flee to" independent of move legality nuances.
 */
export function pseudoDestinations(chess: Chess, square: Square): Square[] {
  const piece = chess.get(square)
  if (!piece) return []
  const bySquare = new Map(allPieces(chess).map((p) => [p.square, p]))
  const file = fileOf(square)
  const rank = rankOf(square)
  const destinations: Square[] = []

  const tryStep = (f: number, r: number): boolean => {
    const dest = squareOf(f, r)
    if (!dest) return false
    const occupant = bySquare.get(dest)
    if (!occupant) {
      destinations.push(dest)
      return true
    }
    if (occupant.color !== piece.color) destinations.push(dest)
    return false
  }

  if (piece.type === 'n') {
    for (const [df, dr] of KNIGHT_OFFSETS) tryStep(file + df, rank + dr)
  } else if (piece.type === 'k') {
    for (const [df, dr] of KING_OFFSETS) tryStep(file + df, rank + dr)
  } else {
    const directions =
      piece.type === 'r'
        ? ROOK_RAY_DIRECTIONS
        : piece.type === 'b'
          ? BISHOP_RAY_DIRECTIONS
          : piece.type === 'q'
            ? [...ROOK_RAY_DIRECTIONS, ...BISHOP_RAY_DIRECTIONS]
            : []
    for (const [df, dr] of directions) {
      let f = file + df
      let r = rank + dr
      while (tryStep(f, r)) {
        f += df
        r += dr
      }
    }
    // Pawns are not part of the trapped-piece motif (they rarely get
    // "trapped" in the tactical sense) — no offsets generated for 'p'.
  }

  return destinations
}
