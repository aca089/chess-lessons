// Drill explanations: turns a drill card's solution line (and, on failure,
// the user's own move + its refutation) into plain-language teaching copy.
// No React imports in this module (see AGENTS.md conventions).
//
// docs/PRODUCT.md's "Teach, don't just grade" principle (tasks/T038-drill-explanations.md):
// explanations are template-based, synthesized only from data already
// computable on-device (motif classification from T011's reusable checkers,
// the deep-pass best line, winP before/after, material accounting, mate
// detection) — no LLM (ADR-0001: no paid services). Honesty rule: when a
// template can't name a specific mechanism, fall back to the eval story
// rather than emit a wrong specific claim (same philosophy as T011's motif
// fallback bucket).

import { Chess, type Square } from 'chess.js'
import {
  PIECE_VALUES,
  allPieces,
  applyLine,
  opponent,
  type Color,
  type PieceType,
} from '../diagnosis/motifs/board'
import { classifyMotif, type Motif } from '../diagnosis/motifs'
import { isHangingPieceCapture, materialSwing } from '../diagnosis/leaks'
import { winPFromEval, type PositionEval } from '../diagnosis/winprob'

/** Plain-language explanation shown in the drill UI after a card is solved or revealed. */
export interface Explanation {
  /** One or two sentences of templated prose — the thing rendered to the user. */
  summary: string
  /** The line (SAN) this explanation is about, for the UI's steppable board. */
  line: string[]
}

const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

function pieceName(type: PieceType): string {
  return PIECE_NAMES[type]
}

/** Rounds a winP/eval number to one decimal for display, matching leak-detail's rounding convention. */
function fmtWinP(value: number): string {
  return `${Math.round(value)}`
}

/** True if a FEN parses to a legal chess.js position. */
function tryParse(fen: string): Chess | undefined {
  try {
    return new Chess(fen)
  } catch {
    return undefined
  }
}

/**
 * Names the enemy piece(s) a fork attacks, for "forks king and rook"-style
 * language. Mirrors `isFork`'s own attacker/target search (src/lib/diagnosis/motifs/fork.ts)
 * but returns the *names* of the targets instead of a boolean, since the
 * explanation needs to name the pieces, not just confirm the pattern.
 */
function forkTargets(position: Chess, moverColor: Color): PieceType[] | undefined {
  const enemyColor = opponent(moverColor)
  const enemyPieces = allPieces(position).filter((p) => p.color === enemyColor)
  const attackers = allPieces(position).filter((p) => p.color === moverColor)

  for (const attacker of attackers) {
    const targets = enemyPieces.filter((enemy) =>
      position.attackers(enemy.square, moverColor).includes(attacker.square),
    )
    if (targets.length < 2) continue
    const hasKing = targets.some((t) => t.type === 'k')
    const combinedValue = targets
      .filter((t) => t.type !== 'k')
      .reduce((sum, t) => sum + PIECE_VALUES[t.type], 0)
    if (hasKing || combinedValue >= 5) {
      return targets.map((t) => t.type)
    }
  }
  return undefined
}

/** Sorted, de-duplicated, human-readable list of piece names ("king and rook", "two rooks"). */
function namePieceList(types: PieceType[]): string {
  const counts = new Map<PieceType, number>()
  for (const t of types) counts.set(t, (counts.get(t) ?? 0) + 1)
  const parts = Array.from(counts.entries()).map(([type, count]) => {
    const name = pieceName(type)
    if (count === 1) return type === 'k' ? 'the king' : `the ${name}`
    return `two ${name}s`
  })
  if (parts.length === 1) return parts[0] as string
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}

/**
 * Names the victim of a hanging-piece / material-capture key move, e.g.
 * "wins a knight" — derived from the captured piece on the key move, the
 * same signal `isHangingPieceCapture`/`materialSwing` already compute from.
 */
function capturedPieceType(fenBefore: string, bestLine: string[]): PieceType | undefined {
  const chess = tryParse(fenBefore)
  if (!chess || bestLine.length === 0) return undefined
  try {
    const move = chess.move(bestLine[0] as string)
    return move.captured as PieceType | undefined
  } catch {
    return undefined
  }
}

/** Best-effort SAN of the key move's destination square, for "on {square}" phrasing. */
function keyMoveTo(fenBefore: string, bestLine: string[]): Square | undefined {
  const chess = tryParse(fenBefore)
  if (!chess || bestLine.length === 0) return undefined
  try {
    return chess.move(bestLine[0] as string).to
  } catch {
    return undefined
  }
}

/**
 * Explains why the engine's solution line works, from the position before
 * the key move. `motif`, if supplied, is T011's classification for this
 * exact (fenBefore, bestLine) pair (callers should pass `classifyMotif`'s
 * own result to avoid reclassifying); when omitted this function classifies
 * it itself so callers may pass either.
 */
export function explainBest(fen: string, solutionLine: string[], motif?: Motif): Explanation {
  if (solutionLine.length === 0) {
    return { summary: 'No solution line is available for this position.', line: [] }
  }

  const applied = applyLine(fen, solutionLine)
  const resolvedMotif = motif ?? classifyMotif(fen, solutionLine)
  const keyMove = solutionLine[0] as string

  if (applied.endsInMate) {
    const mateInMoves = Math.ceil(solutionLine.length / 2)
    const plural = mateInMoves === 1 ? '' : 's'
    return {
      summary: `${keyMove} forces mate in ${mateInMoves} move${plural}.`,
      line: solutionLine,
    }
  }

  const before = tryParse(fen)
  if (before && applied.positions.length > 0) {
    const moverColor = before.turn()
    const afterKeyMove = applied.positions[0] as Chess

    if (resolvedMotif === 'fork') {
      const targets = forkTargets(afterKeyMove, moverColor)
      if (targets) {
        return {
          summary: `${keyMove} forks ${namePieceList(targets)} — you win material next move.`,
          line: solutionLine,
        }
      }
    }

    if (resolvedMotif === 'pin-skewer') {
      const to = keyMoveTo(fen, solutionLine)
      return {
        summary: to
          ? `${keyMove} pins an enemy piece against a more valuable one behind it on ${to} — it can't move without losing material.`
          : `${keyMove} pins an enemy piece against a more valuable one behind it — it can't move without losing material.`,
        line: solutionLine,
      }
    }

    if (resolvedMotif === 'discovered-attack') {
      return {
        summary: `${keyMove} unveils an attack from a piece that was blocked — the enemy can't stop both threats at once.`,
        line: solutionLine,
      }
    }

    if (resolvedMotif === 'trapped-piece') {
      return {
        summary: `${keyMove} traps an enemy piece — it has no safe square to run to and is lost.`,
        line: solutionLine,
      }
    }
  }

  const swing = materialSwing(fen, solutionLine)
  if (swing >= 2 || resolvedMotif === 'material-capture') {
    const victim = capturedPieceType(fen, solutionLine)
    if (victim) {
      const hanging = isHangingPieceCapture(fen, solutionLine)
      return {
        summary: hanging
          ? `${keyMove} wins the undefended ${pieceName(victim)} — a free capture.`
          : `${keyMove} wins the ${pieceName(victim)}, netting material.`,
        line: solutionLine,
      }
    }
    if (swing >= 2) {
      return {
        summary: `${keyMove} wins material (about ${swing} point${swing === 1 ? '' : 's'}) over the next few moves.`,
        line: solutionLine,
      }
    }
  }

  // Honesty-rule fallback: no specific mechanism could be named — describe
  // the eval story instead of guessing at a wrong specific claim.
  return {
    summary: `${keyMove} keeps or improves your advantage here, even though the exact tactic is hard to name simply.`,
    line: solutionLine,
  }
}

/**
 * Explains why the user's actual move loses, given the refutation line the
 * engine finds after it (computed on demand via `Engine.evaluate`, per this
 * task's Context — this function is pure and just formats the result) and
 * the eval right after the user's move (from the mover's own perspective,
 * i.e. the perspective of the side who just played `userMove` — matching
 * `winPFromEval`'s "side to move" convention flipped once, since `evalAfter`
 * describes the position from the *opponent's* side to move; see below).
 *
 * `fen` is the position *before* the user's move (so a "before" winP can be
 * computed for the "+X to -Y" framing); `evalAfter` is the position's eval
 * once the full refutation line has been played out, from the perspective of
 * whoever is to move in that final position.
 */
export function explainUserMove(
  fen: string,
  userMove: string,
  refutationLine: string[],
  evalAfter: PositionEval,
): Explanation {
  const before = tryParse(fen)
  if (!before) {
    return { summary: `${userMove} does not hold up, but the position could not be re-derived.`, line: refutationLine }
  }

  const moverColor = before.turn()

  let afterUserMove: Chess
  try {
    afterUserMove = new Chess(fen)
    afterUserMove.move(userMove)
  } catch {
    return { summary: `${userMove} does not hold up here.`, line: refutationLine }
  }

  if (refutationLine.length === 0) {
    return {
      summary: `${userMove} does not hold up here — the engine finds a strong reply, though the exact line isn't available.`,
      line: [],
    }
  }

  const reply = refutationLine[0] as string
  const applied = applyLine(afterUserMove.fen(), refutationLine)

  // "winP after" is recorded from the perspective of whoever is to move in
  // the final position of the refutation line; flip it back to the user's
  // own perspective (moverColor) the same way winPDrop does, by checking
  // parity: an odd number of plies in the refutation line means the final
  // side-to-move is the opponent (same convention as ErrorEvent's bestLine).
  const finalSideIsOpponent = refutationLine.length % 2 === 1
  const winPAfterForUser = finalSideIsOpponent ? 100 - winPFromEval(evalAfter) : winPFromEval(evalAfter)

  if (applied.endsInMate) {
    return {
      summary: `${userMove} runs into ${reply} — you get mated.`,
      line: refutationLine,
    }
  }

  const victimSquare = keyMoveTo(afterUserMove.fen(), refutationLine)
  const victim = capturedPieceType(afterUserMove.fen(), refutationLine)
  if (victim) {
    return {
      summary: `${userMove} runs into ${reply} — you lose the ${pieceName(victim)}${
        victimSquare ? ` on ${victimSquare}` : ''
      }, dropping to ${fmtWinP(winPAfterForUser)}% winning chances.`,
      line: refutationLine,
    }
  }

  const trappedAfterReply = applied.positions[0]
  if (trappedAfterReply) {
    const opponentColor = opponent(moverColor)
    const trapped = allPieces(trappedAfterReply)
      .filter((p) => p.color === moverColor && p.type !== 'k' && p.type !== 'p')
      .find((p) => trappedAfterReply.attackers(p.square, opponentColor).length > 0)
    if (trapped) {
      return {
        summary: `${userMove} runs into ${reply} — the ${pieceName(trapped.type)} is trapped; your winning chances drop to ${fmtWinP(
          winPAfterForUser,
        )}%.`,
        line: refutationLine,
      }
    }
  }

  // Honesty-rule fallback: describe the eval swing rather than guess a
  // mechanism that couldn't be confirmed.
  return {
    summary: `${userMove} runs into ${reply} and gives back most of your advantage — winning chances drop to ${fmtWinP(
      winPAfterForUser,
    )}%.`,
    line: refutationLine,
  }
}
