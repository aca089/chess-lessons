// Game-phase tagging and endgame material-signature classification.
// No React imports in this module (see AGENTS.md).
//
// Rules are the contract in docs/reference/diagnosis-taxonomy.md — do not
// change the boundaries here without a proposed ADR (they are taxonomy
// thresholds):
//   - Opening: plies 1-20, extended while still in the game's ECO line.
//   - Endgame: total non-pawn material (Q=9, R=5, B=N=3, both sides summed) <= 12.
//   - Middlegame: everything between.

import { Chess } from 'chess.js'

export type GamePhase = 'opening' | 'middlegame' | 'endgame'

export type MaterialSignature = 'R-ending' | 'pawn-ending' | 'minor-piece' | 'Q-ending'

/** Piece values used for the endgame material-total boundary (taxonomy spec). */
const PIECE_VALUES: Record<string, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 0,
  k: 0,
}

/** The taxonomy's opening ply window: plies 1-20 (may extend while still in ECO book). */
export const OPENING_PLY_LIMIT = 20

/** The taxonomy's endgame material-total boundary: <= 12 combined non-pawn points. */
export const ENDGAME_MATERIAL_THRESHOLD = 12

/** Sums non-pawn material points (Q=9,R=5,B=N=3) across both sides for a FEN position. */
export function totalNonPawnMaterial(fen: string): number {
  const chess = new Chess(fen)
  let total = 0
  for (const row of chess.board()) {
    for (const square of row) {
      if (!square) continue
      total += PIECE_VALUES[square.type] ?? 0
    }
  }
  return total
}

/**
 * Tags a ply's game phase. `ply` is 1-based. `stillInEcoLine` lets a caller
 * extend the opening window past ply 20 while book theory continues (the
 * spec's "extended while still in the game's ECO line" clause) — callers
 * without that signal can omit it and fall back to the fixed ply window.
 */
export function tagPhase(
  ply: number,
  fenBefore: string,
  stillInEcoLine = false,
): GamePhase {
  if (ply <= OPENING_PLY_LIMIT || stillInEcoLine) return 'opening'
  if (totalNonPawnMaterial(fenBefore) <= ENDGAME_MATERIAL_THRESHOLD) return 'endgame'
  return 'middlegame'
}

/**
 * Classifies an endgame position's material signature (taxonomy leak #7
 * grouping): R-ending, pawn-ending, minor-piece, or Q-ending. Checked in a
 * fixed priority order when multiple piece types remain (queens dominate the
 * classification, then rooks, then minors; an endgame with no pieces beyond
 * pawns/kings is a pawn-ending).
 */
export function materialSignature(fen: string): MaterialSignature {
  const chess = new Chess(fen)
  let queens = 0
  let rooks = 0
  let minors = 0
  for (const row of chess.board()) {
    for (const square of row) {
      if (!square) continue
      if (square.type === 'q') queens++
      else if (square.type === 'r') rooks++
      else if (square.type === 'b' || square.type === 'n') minors++
    }
  }
  if (queens > 0) return 'Q-ending'
  if (rooks > 0) return 'R-ending'
  if (minors > 0) return 'minor-piece'
  return 'pawn-ending'
}
