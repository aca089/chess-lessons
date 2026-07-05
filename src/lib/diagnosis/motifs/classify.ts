// Tactical motif classifier (T011).
// docs/reference/diagnosis-taxonomy.md's "Motif classification (leak 4)":
// classify from the deep-pass best line at the position before the miss,
// checked in order: mate pattern (back-rank refinement) -> fork ->
// pin/skewer -> discovered attack -> trapped piece -> material capture
// (fallback). Only deep-pass lines are eligible per ADR-0003 — callers must
// not pass shallow-pass bestLine data in here (T012/T010 own that gate).
//
// Bias per T011's context note: return the material-capture fallback over a
// wrong specific label. Every checker below only returns true for a clearly
// matched, mechanically-verified pattern; anything ambiguous (empty line,
// unparseable moves, no pattern matched) falls through to the fallback.

import { Chess, type Square } from 'chess.js'
import { applyLine } from './board'
import { isBackRankMate, isMatePattern } from './mate'
import { isFork } from './fork'
import { isPinOrSkewer } from './pinSkewer'
import { isDiscoveredAttack } from './discoveredAttack'
import { hasTrappedPiece } from './trappedPiece'
import type { Motif } from './types'

/**
 * Classifies the tactical motif the player missed, given the position before
 * their move (`fenBefore`) and the engine's best line from that position
 * (SAN moves, deep-pass only). The "key move" is the first move of the best
 * line — the move the player should have played.
 */
export function classifyMotif(fenBefore: string, bestLine: string[]): Motif {
  if (bestLine.length === 0) return 'material-capture'

  const applied = applyLine(fenBefore, bestLine)
  if (applied.positions.length === 0) return 'material-capture'

  if (isMatePattern(applied)) {
    return isBackRankMate(applied) ? 'back-rank' : 'mate-pattern'
  }

  let beforeKeyMove: Chess
  let moverColor: 'w' | 'b'
  let keyMoveTo: Square
  try {
    beforeKeyMove = new Chess(fenBefore)
    moverColor = beforeKeyMove.turn()
    const applier = new Chess(fenBefore)
    const move = applier.move(bestLine[0] as string)
    keyMoveTo = move.to
  } catch {
    return 'material-capture'
  }
  const afterKeyMove = applied.positions[0] as Chess

  if (isFork(afterKeyMove, moverColor)) return 'fork'
  if (isPinOrSkewer(afterKeyMove, moverColor, beforeKeyMove, keyMoveTo)) return 'pin-skewer'
  if (isDiscoveredAttack(beforeKeyMove, afterKeyMove, moverColor, keyMoveTo)) {
    return 'discovered-attack'
  }

  const victimColor = moverColor === 'w' ? 'b' : 'w'
  if (hasTrappedPiece(afterKeyMove, victimColor)) return 'trapped-piece'

  return 'material-capture'
}
