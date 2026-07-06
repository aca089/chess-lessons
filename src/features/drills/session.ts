// Drill session state machine: replays a card's solution line move-by-move
// against user input, grades the outcome, and sequences the queue.
// UI-lifecycle logic (feeds React state in useDrillSession.ts) but written
// with no React imports so it's unit-testable on its own — mirrors the
// pattern of other features/*/use*.ts helpers (e.g. report/detail/evidence.ts).
//
// Grading (per T017's Context, "quality grades = failed (0) / with-hints (1) /
// clean (2)"): SRS math itself is T017's scope, out of this task — this module
// only produces the grade + per-card outcome so a result hook (T017, once
// merged) can turn it into an `srs` update. Until T017 merges, the task's own
// Context says to use dueAt ordering directly, which is exactly what
// `getDailyQueue` here does (no SM-2 interval math).
import { Chess } from 'chess.js'
import type { DrillCard } from '../../lib/db/types'

export type DrillGrade = 'failed' | 'with-hints' | 'clean'

export interface QueueOptions {
  cap?: number
}

const DEFAULT_QUEUE_CAP = 6

/**
 * Cards due at or before `now`, newest-mistake-first (per T017's Context —
 * "newest-mistake-first" reads as most-recently-played game first), capped.
 * This is the ordering rule from T017's task file applied directly to
 * `playedAt` since the scheduler itself hasn't merged yet (this task's own
 * Context: "until T017 merges, use dueAt ordering directly").
 */
export function getDailyQueue(cards: DrillCard[], now: number, options: QueueOptions = {}): DrillCard[] {
  const cap = options.cap ?? DEFAULT_QUEUE_CAP
  return cards
    .filter((card) => card.srs.dueAt <= now)
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, cap)
}

/**
 * User move input as (from, to, promotion?) rather than a concatenated LAN
 * string — chess.js's object form ignores a stray `promotion` on a
 * non-pawn-promotion move, whereas `${from}${to}q` throws "Invalid move" for
 * e.g. a plain rook move. Board input (drag/tap) naturally produces
 * from/to/promotion separately anyway.
 */
export interface UserMoveInput {
  from: string
  to: string
  promotion?: string
}

// Note: "the user replayed their own losing move" is not a distinct
// MoveOutcome — callers check that up front via `isOriginalMistake` before
// calling `attemptMove` at all (attemptMove only ever sees moves that
// weren't already short-circuited that way).
export type MoveOutcome =
  | { kind: 'correct'; done: boolean; replySan?: string; fenAfterReply: string }
  | { kind: 'wrong-move'; fenAfterAttempt: string }
  | { kind: 'illegal' }

export interface CardSessionState {
  card: DrillCard
  /** FEN of the position currently on the board (advances as the line plays out). */
  fen: string
  /** Index into `card.solutionLine` of the next move the user must find. */
  cursor: number
  /** True once a hint was used or "show solution" was triggered for this card. */
  usedHelp: boolean
  /** True once "show solution" replayed the whole line (auto-fail for grading). */
  solutionShown: boolean
  /** True once the full solution line has been played out. */
  complete: boolean
}

/** Starts a fresh session state for one card, board set to its starting FEN. */
export function startCardSession(card: DrillCard): CardSessionState {
  return {
    card,
    fen: card.fen,
    cursor: 0,
    usedHelp: false,
    solutionShown: false,
    complete: card.solutionLine.length === 0,
  }
}

/** The square of the piece that should move next, for the "hint" action. Undefined if no move remains or SAN can't be replayed. */
export function hintSquare(state: CardSessionState): string | undefined {
  const expectedSan = state.card.solutionLine[state.cursor]
  if (!expectedSan) return undefined
  try {
    const chess = new Chess(state.fen)
    const move = chess.move(expectedSan)
    return move.from
  } catch {
    return undefined
  }
}

/**
 * Whether `attemptSan` matches the user's own original move at this point in
 * the line (only meaningful at cursor 0, the position they actually faced in
 * their game) — used to give the distinct "that's what you played" response
 * this task's AC calls for, instead of the generic wrong-move shake.
 */
export function isOriginalMistake(state: CardSessionState, attempt: UserMoveInput): boolean {
  return state.cursor === 0 && sameMove(state.fen, attempt, state.card.userMove)
}

function sameMove(fen: string, a: UserMoveInput, bSan: string): boolean {
  try {
    const ca = new Chess(fen)
    const ma = ca.move(a)
    const cb = new Chess(fen)
    const mb = cb.move(bSan)
    return ma.from === mb.from && ma.to === mb.to && ma.promotion === mb.promotion
  } catch {
    return false
  }
}

/**
 * Applies the user's attempted move (SAN or from/to) at the current cursor.
 * Correct → advances the cursor, auto-plays the engine's reply (next line
 * ply) if the line continues, and reports whether the card is now complete.
 * Wrong → returns the resulting (reverted) fen so the caller can shake and
 * snap back; `isOriginalMistake` should be checked by the caller first for
 * the distinct copy.
 */
export function attemptMove(
  state: CardSessionState,
  attempt: UserMoveInput,
): { state: CardSessionState; outcome: MoveOutcome } {
  const expectedSan = state.card.solutionLine[state.cursor]
  if (!expectedSan) {
    return { state, outcome: { kind: 'illegal' } }
  }

  let chess: Chess
  try {
    chess = new Chess(state.fen)
  } catch {
    return { state, outcome: { kind: 'illegal' } }
  }

  let userMove
  try {
    userMove = chess.move(attempt)
  } catch {
    return { state, outcome: { kind: 'illegal' } }
  }

  const expectedMove = new Chess(state.fen).move(expectedSan)
  const isCorrect =
    userMove.from === expectedMove.from &&
    userMove.to === expectedMove.to &&
    userMove.promotion === expectedMove.promotion

  if (!isCorrect) {
    return {
      state,
      outcome: { kind: 'wrong-move', fenAfterAttempt: chess.fen() },
    }
  }

  // Correct: advance past the user's move, then auto-play the opponent's
  // reply (if any) from the solution line.
  let cursor = state.cursor + 1
  let replySan: string | undefined
  if (cursor < state.card.solutionLine.length) {
    const reply = state.card.solutionLine[cursor]
    try {
      if (reply === undefined) throw new Error('no reply move')
      const replyMove = chess.move(reply)
      replySan = replyMove.san
      cursor += 1
    } catch {
      // Malformed line beyond this point — treat the line as complete here
      // rather than surface a broken auto-reply (conservative: stop, don't guess).
    }
  }

  const complete = cursor >= state.card.solutionLine.length
  const nextState: CardSessionState = { ...state, fen: chess.fen(), cursor, complete }
  return {
    state: nextState,
    outcome: { kind: 'correct', done: complete, ...(replySan ? { replySan } : {}), fenAfterReply: chess.fen() },
  }
}

/** Marks a hint as used (for grading) without changing the board. */
export function markHintUsed(state: CardSessionState): CardSessionState {
  return { ...state, usedHelp: true }
}

/**
 * FENs for each remaining ply in the solution line, in order, for the
 * "show solution" action's animation (this task's AC: "show solution
 * (animate the line)") — the caller steps the board through these one at a
 * time rather than jumping straight to the final position.
 */
export function remainingLinePositions(state: CardSessionState): string[] {
  const positions: string[] = []
  let chess: Chess
  try {
    chess = new Chess(state.fen)
  } catch {
    return positions
  }
  for (let i = state.cursor; i < state.card.solutionLine.length; i++) {
    const nextSan = state.card.solutionLine[i]
    if (nextSan === undefined) break
    try {
      chess.move(nextSan)
    } catch {
      break
    }
    positions.push(chess.fen())
  }
  return positions
}

/** "Show solution": replays the remainder of the line and marks it as shown (counts as a fail for grading, per the SRS quality scale having no partial-credit tier below "with hints"). */
export function showSolution(state: CardSessionState): CardSessionState {
  let chess: Chess
  try {
    chess = new Chess(state.fen)
  } catch {
    return { ...state, solutionShown: true, complete: true }
  }
  for (let i = state.cursor; i < state.card.solutionLine.length; i++) {
    const nextSan = state.card.solutionLine[i]
    if (nextSan === undefined) break
    try {
      chess.move(nextSan)
    } catch {
      break
    }
  }
  return {
    ...state,
    fen: chess.fen(),
    cursor: state.card.solutionLine.length,
    usedHelp: true,
    solutionShown: true,
    complete: true,
  }
}

/**
 * Grade for SRS purposes once a card session is complete: 'failed' if the
 * solution had to be shown, 'with-hints' if a hint was used but the user
 * still played every move themselves, 'clean' otherwise.
 */
export function gradeSession(state: CardSessionState): DrillGrade {
  if (state.solutionShown) return 'failed'
  if (state.usedHelp) return 'with-hints'
  return 'clean'
}
