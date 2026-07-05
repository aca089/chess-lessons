// Per-game error-event extraction: turns a game's evals + clocks into the
// ErrorEvent[] records that all leak detection (T011, T012) consumes.
// No React imports, no DB access — pure functions per docs/reference/diagnosis-taxonomy.md
// and tasks/T010-feature-extraction.md ("(Game, MoveEval[]) -> ErrorEvent[]").

import type { Game, GameMove } from '../pgn/types'
import type { MoveEval } from '../db/types'
import { gradeDrop, winPDrop, winPFromEval, type ErrorGrade, type PositionEval } from './winprob'
import { materialSignature, tagPhase, type GamePhase, type MaterialSignature } from './phase'

/** Standard chess starting position — every game's ply-1 fenBefore. */
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/** WinP threshold and sustain length for "reached a winning position" (taxonomy leak #5). */
export const CONVERSION_WINP_THRESHOLD = 85
export const CONVERSION_SUSTAIN_MOVES = 2

/** Games starting within this many minutes of the player's previous loss count for tilt (leak #8). */
export const TILT_WINDOW_MINUTES = 10

/** One mistake/blunder occurrence, the atom leak detection aggregates over. */
export interface ErrorEvent {
  gameId: string
  ply: number
  fenBefore: string
  userMove: string
  bestLine: string[]
  drop: number
  grade: ErrorGrade
  phase: GamePhase
  materialSignature?: MaterialSignature
  clockBefore: number
  timeSpent: number
}

/** Game-level diagnosis input: the events plus per-game conversion/tilt context. */
export interface GameErrorRecord {
  gameId: string
  events: ErrorEvent[]
  /** Average winP drop across all evaluated moves (an ACPL-equivalent, win-probability based). */
  acplEquivalent: number
  /** True if the player's own winP reached >= 85 for at least 2 consecutive of their moves. */
  reachedWinning: boolean
  /** The player's own result for this game (chess.com per-player result string). */
  result: string
  /** True if this game started within TILT_WINDOW_MINUTES of the player's previous recorded loss. */
  startedWithinMinutesOfPreviousLoss: boolean
}

/** fenBefore for ply N (1-based) is fenAfter of ply N-1, or the start position for ply 1. */
function fenBeforePly(moves: GameMove[], ply: number): string {
  if (ply <= 1) return START_FEN
  const prevMove = moves[ply - 2]
  return prevMove ? prevMove.fenAfter : START_FEN
}

/** Whether it's white's turn to move given a 1-based ply (odd plies are white's moves). */
function sideToMoveIsWhite(ply: number): boolean {
  return ply % 2 === 1
}

function toPositionEval(evaluation: Pick<MoveEval, 'cp' | 'mate'>): PositionEval {
  return {
    ...(evaluation.cp !== undefined ? { cp: evaluation.cp } : {}),
    ...(evaluation.mate !== undefined ? { mate: evaluation.mate } : {}),
  }
}

/**
 * Picks the eval to use for a ply: deep overwrites shallow per ARCHITECTURE.md
 * ("deep overwrites shallow for the same ply").
 */
function bestEvalForPly(evalsByPly: Map<number, MoveEval[]>, ply: number): MoveEval | undefined {
  const candidates = evalsByPly.get(ply)
  if (!candidates || candidates.length === 0) return undefined
  const deep = candidates.find((e) => e.pass === 'deep')
  return deep ?? candidates[0]
}

/**
 * Extracts every mistake/blunder event for one game, from the mover's own
 * moves only (username identifies which side is "the player"; the opponent's
 * errors are not events for this player's report).
 *
 * `evals` should contain evaluations for the position before each played ply
 * (ply 1..moves.length) and ideally the position after the final move too
 * (ply moves.length + 1) so the last move's drop can be graded; evals for
 * plies without a following eval are skipped (no drop can be computed).
 */
export function extractErrorEvents(game: Game, username: string, evals: MoveEval[]): ErrorEvent[] {
  const isWhite = game.white.username.toLowerCase() === username.toLowerCase()
  const isBlack = game.black.username.toLowerCase() === username.toLowerCase()

  const evalsByPly = new Map<number, MoveEval[]>()
  for (const e of evals) {
    const list = evalsByPly.get(e.ply) ?? []
    list.push(e)
    evalsByPly.set(e.ply, list)
  }

  const events: ErrorEvent[] = []

  for (let i = 0; i < game.moves.length; i++) {
    const move = game.moves[i]
    if (!move) continue
    const ply = move.ply

    // Only grade moves played by the player we're extracting for.
    const moverIsWhite = sideToMoveIsWhite(ply)
    if (moverIsWhite && !isWhite) continue
    if (!moverIsWhite && !isBlack) continue

    const beforeEval = bestEvalForPly(evalsByPly, ply)
    const afterEval = bestEvalForPly(evalsByPly, ply + 1)
    if (!beforeEval || !afterEval) continue

    const drop = winPDrop(toPositionEval(beforeEval), toPositionEval(afterEval))
    const grade = gradeDrop(drop)
    if (grade === 'none' || grade === 'inaccuracy') continue

    const fenBefore = fenBeforePly(game.moves, ply)
    const phase = tagPhase(ply, fenBefore)

    events.push({
      gameId: game.id,
      ply,
      fenBefore,
      userMove: move.san,
      bestLine: beforeEval.bestLine,
      drop,
      grade,
      phase,
      ...(phase === 'endgame' ? { materialSignature: materialSignature(fenBefore) } : {}),
      clockBefore: prevClockSecs(game.moves, ply, game.timeControl.baseSecs),
      timeSpent: move.timeSpentSecs,
    })
  }

  return events
}

/**
 * The mover's own clock reading before their ply-N move: their own clock after
 * ply N-2 (two plies back, same side), or the base time for that side's first
 * move. `moves[ply - 2]` (one ply back) is the *opponent's* move and must never
 * be used here — see T021 / M1 review B2.
 */
function prevClockSecs(moves: GameMove[], ply: number, baseSecs: number): number {
  const prevOwnMove = moves[ply - 3]
  return prevOwnMove ? prevOwnMove.clockSecs : baseSecs
}

/**
 * Computes the player's own average winP drop across all of their evaluated
 * moves (an ACPL-equivalent expressed in win-probability points), independent
 * of error-grade thresholds — this is a continuous per-game signal, not just
 * a count of mistakes/blunders.
 */
export function averageWinPDrop(game: Game, username: string, evals: MoveEval[]): number {
  const isWhite = game.white.username.toLowerCase() === username.toLowerCase()
  const isBlack = game.black.username.toLowerCase() === username.toLowerCase()

  const evalsByPly = new Map<number, MoveEval[]>()
  for (const e of evals) {
    const list = evalsByPly.get(e.ply) ?? []
    list.push(e)
    evalsByPly.set(e.ply, list)
  }

  let total = 0
  let count = 0
  for (const move of game.moves) {
    const ply = move.ply
    const moverIsWhite = sideToMoveIsWhite(ply)
    if (moverIsWhite && !isWhite) continue
    if (!moverIsWhite && !isBlack) continue

    const beforeEval = bestEvalForPly(evalsByPly, ply)
    const afterEval = bestEvalForPly(evalsByPly, ply + 1)
    if (!beforeEval || !afterEval) continue

    total += winPDrop(toPositionEval(beforeEval), toPositionEval(afterEval))
    count++
  }
  return count > 0 ? total / count : 0
}

/**
 * Flags whether the player's own winP reached >= CONVERSION_WINP_THRESHOLD for
 * at least CONVERSION_SUSTAIN_MOVES consecutive evaluated positions where they
 * were to move (taxonomy leak #5's "sustained 2+ moves" clause).
 */
export function reachedWinning(game: Game, username: string, evals: MoveEval[]): boolean {
  const isWhite = game.white.username.toLowerCase() === username.toLowerCase()
  const isBlack = game.black.username.toLowerCase() === username.toLowerCase()

  const evalsByPly = new Map<number, MoveEval[]>()
  for (const e of evals) {
    const list = evalsByPly.get(e.ply) ?? []
    list.push(e)
    evalsByPly.set(e.ply, list)
  }

  let consecutive = 0
  // Evaluate the position before each of the player's own moves, from their
  // own side-to-move perspective (winPFromEval on that ply's eval directly).
  for (let ply = 1; ply <= game.moves.length; ply++) {
    const moverIsWhite = sideToMoveIsWhite(ply)
    const isPlayersMove = moverIsWhite ? isWhite : isBlack
    if (!isPlayersMove) continue

    const evaluation = bestEvalForPly(evalsByPly, ply)
    if (!evaluation) {
      consecutive = 0
      continue
    }
    const winPForMover = winPFromEval(toPositionEval(evaluation))
    if (winPForMover >= CONVERSION_WINP_THRESHOLD) {
      consecutive++
      if (consecutive >= CONVERSION_SUSTAIN_MOVES) return true
    } else {
      consecutive = 0
    }
  }
  return false
}

/** The chess.com per-player result string for `username` in this game. */
export function resultFor(game: Game, username: string): string {
  if (game.white.username.toLowerCase() === username.toLowerCase()) return game.white.result
  if (game.black.username.toLowerCase() === username.toLowerCase()) return game.black.result
  return 'unknown'
}

/** Chess.com per-player result strings that count as a loss for tilt detection (leak #8). */
const LOSS_RESULTS = new Set(['checkmated', 'timeout', 'resigned', 'abandoned'])

export function isLossResult(result: string): boolean {
  return LOSS_RESULTS.has(result)
}

/**
 * Estimates the game's start time (unix seconds) from its end time and moves.
 *
 * Chess.com only exposes `end_time`; there is no start-time field in the API
 * response or the PGN headers this parser reads (see docs/reference/chesscom-api.md).
 * We reconstruct elapsed wall-clock duration from the parsed per-side clocks:
 * each move's `timeSpentSecs` (base/prior-own-clock minus resulting clock, plus
 * increment, clamped >= 0 — see T021) is exactly the think time charged to that
 * move, and the game's total duration is the sum of every move's think time
 * across both sides (the clock only runs while it is that side's turn, so the
 * two players' think times never overlap and nothing else consumes wall-clock
 * time in this model). `startTime = endTime - sum(timeSpentSecs)`.
 *
 * Precision: this is an *estimate*, not exact — it ignores server-side
 * lag/latency between moves (time the clock isn't visibly running but the
 * wall clock still is), so it under-estimates true elapsed time and therefore
 * over-estimates start time (i.e. biases toward "started later," the
 * conservative direction for a "started soon after a loss" tilt test — it
 * will not over-flag tilt due to this bias). Precision is bounded by the
 * 0.1s clock-comment resolution.
 */
export function estimateGameStartTime(game: Game): number {
  const elapsedSecs = game.moves.reduce((sum, m) => sum + m.timeSpentSecs, 0)
  return game.endTime - elapsedSecs
}

/**
 * Builds the game-level record consumed by leak aggregation: events plus the
 * conversion/tilt context. `previousGameEndTime` and `previousGameWasLoss`
 * let the caller (which knows the player's full, time-ordered game history)
 * supply the tilt window's precondition without this module doing DB access.
 */
export function buildGameErrorRecord(
  game: Game,
  username: string,
  evals: MoveEval[],
  previousLoss?: { endTime: number },
): GameErrorRecord {
  const events = extractErrorEvents(game, username, evals)
  const startTime = estimateGameStartTime(game)
  const startedWithinMinutesOfPreviousLoss =
    previousLoss !== undefined &&
    (startTime - previousLoss.endTime) / 60 < TILT_WINDOW_MINUTES &&
    startTime - previousLoss.endTime >= 0

  return {
    gameId: game.id,
    events,
    acplEquivalent: averageWinPDrop(game, username, evals),
    reachedWinning: reachedWinning(game, username, evals),
    result: resultFor(game, username),
    startedWithinMinutesOfPreviousLoss,
  }
}
